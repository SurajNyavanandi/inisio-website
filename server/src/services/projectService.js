import Project from '../models/Project.js';
import notificationService from './notificationService.js';
import { isDBConnected } from '../config/db.js';
import config from '../config/env.js';
import { escapeRegex } from '../validators/requestValidators.js';
import { sendDprStatusEmail } from '../utils/emailService.js';
import {
  checkUserAssessmentQuota,
  createQuotaExceededError,
  normalizeEmail,
  normalizeMobile10,
} from '../utils/assessmentQuota.js';
import { buildInitialJourney } from './executionJourneyService.js';
import { deleteDocumentsForParent } from './documentService.js';

let memoryProjects = [];

export const getMemoryProjects = () => memoryProjects;

const ADMIN_PROJECT_ROLES = new Set([
  'admin',
  'superadmin',
  'admin1',
  'admin2',
  'admin3',
]);

const matchesPartnerAssignment = (assignedValue, requesterEmail, requesterName, prefix) => {
  const val = String(assignedValue || '').trim().toLowerCase();
  if (!val) return false;
  const email = String(requesterEmail || '').trim().toLowerCase();
  if (prefix === 'ca') {
    return Boolean(email && (val === email || val === `ca:${email}`));
  }
  const name = String(requesterName || '').trim().toLowerCase();
  if (email && (val === email || val === `${prefix}:${email}` || val.includes(email))) return true;
  if (name && name.length >= 2 && (val === name || val === `${prefix}:${name}`)) return true;
  return val === prefix || val === `${prefix}:`;
};

const canAccessProjectRecord = (project, role = 'user', userId = null, userEmail = null, userName = null) => {
  if (ADMIN_PROJECT_ROLES.has(role)) return true;
  const cleanEmail = normalizeEmail(userEmail);
  const isOwner =
    (userId && project.userId && String(project.userId) === String(userId)) ||
    (cleanEmail && normalizeEmail(project.email) === cleanEmail);
  if (isOwner) return true;

  if (role === 'ca') return matchesPartnerAssignment(project.assignedCA, cleanEmail, userName, 'ca');
  if (role === 'dpr' || role === 'dpr_consultant') return matchesPartnerAssignment(project.dprAssignedTo, cleanEmail, userName, 'dpr');
  if (role === 'prosync' || role === 'prosync_admin') return matchesPartnerAssignment(project.consultationAssignedTo, cleanEmail, userName, 'prosync');
  return false;
};

const DPR_STATUS_MILESTONES = new Set([
  'dpr requested',
  'dpr in progress',
  'in review',
  'under review',
  'dpr ready',
  'dpr completed',
  'completed',
  'approved',
  'bank sanction approved',
]);

const notifyProjectDprUpdate = (previous = {}, updated = {}) => {
  try {
    const prevStatus = String(previous?.status || '').trim();
    const nextStatus = String(updated?.status || '').trim();
    const prevAssigned = String(previous?.dprAssignedTo || '').trim();
    const nextAssigned = String(updated?.dprAssignedTo || '').trim();

    const normNext = nextStatus.toLowerCase();
    const statusHit =
      Boolean(nextStatus) &&
      normNext !== prevStatus.toLowerCase() &&
      (DPR_STATUS_MILESTONES.has(normNext) || normNext.includes('dpr'));
    const assignedHit = Boolean(nextAssigned) && nextAssigned.toLowerCase() !== prevAssigned.toLowerCase();

    if (!statusHit && !assignedHit) return;

    const projectName = updated?.projectName || previous?.projectName || 'Greenfield Project';
    const promoterEmail = String(updated?.email || previous?.email || '').trim();
    const promoterName = updated?.promoterName || previous?.promoterName || 'Promoter';
    const displayStatus = statusHit ? nextStatus : 'DPR Assigned';
    const note = updated?.caReviewNotes || '';

    if (promoterEmail && promoterEmail.includes('@')) {
      sendDprStatusEmail({
        to: promoterEmail,
        name: promoterName,
        projectName,
        status: displayStatus,
        assignedTo: nextAssigned,
        note,
        recipientType: 'promoter',
      }).catch(() => {});
    }

    if (assignedHit && nextAssigned.includes('@')) {
      sendDprStatusEmail({
        to: nextAssigned,
        name: nextAssigned.split('@')[0],
        projectName,
        status: displayStatus,
        assignedTo: nextAssigned,
        note,
        recipientType: 'consultant',
      }).catch(() => {});
    }

    if (statusHit && normNext.includes('requested')) {
      const adminInbox = (process.env.ADMIN_EMAIL || config.ADMIN_EMAIL || '').trim();
      if (adminInbox && adminInbox.includes('@') && !adminInbox.endsWith('@example.com')) {
        sendDprStatusEmail({
          to: adminInbox,
          name: 'Admin',
          projectName,
          status: displayStatus,
          assignedTo: nextAssigned,
          note: `Requested by ${promoterName}${promoterEmail ? ` (${promoterEmail})` : ''}`,
          recipientType: 'admin',
        }).catch(() => {});
      }
    }
  } catch (err) {
    console.warn('[ProjectService] DPR email notification notice:', err.message);
  }
};

export const getProjects = async (filter = {}, userRole = 'admin', userId = null, userEmail = null) => {
  if (!ADMIN_PROJECT_ROLES.has(userRole) && !userId && !userEmail) {
    return [];
  }

  const parsedLimit = parseInt(filter.limit, 10);
  const parsedPage = parseInt(filter.page, 10);
  const limit = Math.min(100, Math.max(1, Number.isFinite(parsedLimit) ? parsedLimit : 100));
  const page = Math.max(1, Number.isFinite(parsedPage) ? parsedPage : 1);
  const skip = (page - 1) * limit;
  const isAdmin = ADMIN_PROJECT_ROLES.has(userRole);

  if (isDBConnected()) {
    try {
      const andClauses = [];

      if (!isAdmin) {
        const ownerOr = [];
        if (userId) ownerOr.push({ userId });
        if (userEmail) ownerOr.push({ email: { $regex: new RegExp(`^${escapeRegex(userEmail.trim())}$`, 'i') } });

        if (userRole === 'ca' && userEmail) {
          ownerOr.push({ assignedCA: { $regex: new RegExp(`^(?:ca:)?${escapeRegex(userEmail.trim())}$`, 'i') } });
        } else if ((userRole === 'dpr' || userRole === 'dpr_consultant') && userEmail) {
          ownerOr.push({ dprAssignedTo: { $regex: new RegExp(escapeRegex(userEmail.trim()), 'i') } });
        } else if ((userRole === 'prosync' || userRole === 'prosync_admin') && userEmail) {
          ownerOr.push({ consultationAssignedTo: { $regex: new RegExp(escapeRegex(userEmail.trim()), 'i') } });
        }

        if (ownerOr.length > 0) {
          andClauses.push({ $or: ownerOr });
        } else {
          return [];
        }
      }

      if (filter.email && isAdmin) {
        andClauses.push({ email: { $regex: new RegExp(`^${escapeRegex(filter.email.trim())}$`, 'i') } });
      }
      if (filter.status) {
        andClauses.push({ status: { $regex: new RegExp(`^${escapeRegex(filter.status.trim())}$`, 'i') } });
      }
      if (filter.search) {
        const safeSearch = escapeRegex(filter.search.trim());
        andClauses.push({
          $or: [
            { projectName: { $regex: safeSearch, $options: 'i' } },
            { promoterName: { $regex: safeSearch, $options: 'i' } },
            { industry: { $regex: safeSearch, $options: 'i' } },
            { location: { $regex: safeSearch, $options: 'i' } },
            { email: { $regex: safeSearch, $options: 'i' } },
          ],
        });
      }

      const query = andClauses.length > 1 ? { $and: andClauses } : andClauses[0] || {};
      const projects = await Project.find(query).sort({ updatedAt: -1 }).skip(skip).limit(limit).lean();
      return projects;
    } catch (err) {
      console.warn('MongoDB query failed in getProjects, using memory fallback:', err.message);
    }
  }

  // Memory fallback filtering
  let results = [...memoryProjects];
  if (!isAdmin) {
    results = results.filter((p) => canAccessProjectRecord(p, userRole, userId, userEmail));
  }

  if (filter.email && isAdmin) {
    const em = filter.email.toLowerCase().trim();
    results = results.filter((p) => p.email && p.email.toLowerCase().trim() === em);
  }
  if (filter.status) {
    const st = filter.status.toLowerCase().trim();
    results = results.filter((p) => (p.status || '').toLowerCase().trim() === st);
  }
  if (filter.search) {
    const s = filter.search.toLowerCase().trim();
    results = results.filter(
      (p) =>
        (p.projectName && p.projectName.toLowerCase().includes(s)) ||
        (p.promoterName && p.promoterName.toLowerCase().includes(s)) ||
        (p.industry && p.industry.toLowerCase().includes(s)) ||
        (p.location && p.location.toLowerCase().includes(s)) ||
        (p.email && p.email.toLowerCase().includes(s))
    );
  }

  return results
    .sort((a, b) => new Date(b.updatedAt || b.createdAt || 0).getTime() - new Date(a.updatedAt || a.createdAt || 0).getTime())
    .slice(skip, skip + limit);
};

export const createProject = async (rawProjectData, userOrId = null, explicitRole = null) => {
  const userObj =
    userOrId && typeof userOrId === 'object' && (userOrId._id || userOrId.email || userOrId.role)
      ? userOrId
      : null;
  const userId = userObj ? userObj._id : userOrId || null;
  const userRole = explicitRole || userObj?.role || 'user';

  const projectData = { ...rawProjectData };
  const clientProjectId = String(projectData.clientProjectId || '').trim();
  const existingRecordId = String(projectData._id || projectData.id || '').trim();
  delete projectData._id;
  delete projectData.id;
  delete projectData.__v;
  delete projectData.createdAt;
  delete projectData.updatedAt;
  delete projectData.userId;

  const isPrivileged = ['admin', 'admin1', 'admin2', 'admin3', 'superadmin'].includes(userRole);
  if (!isPrivileged) {
    delete projectData.status;
    delete projectData.assignedCA;
    delete projectData.assignedBank;
    delete projectData.sanctionDate;
    delete projectData.caReviewNotes;
    delete projectData.dprAssignedTo;
    delete projectData.consultationAssignedTo;
    delete projectData.isFunded;
  }

  const cleanEmail = normalizeEmail(userObj?.email || projectData.email);
  const cleanMobile = projectData.mobile || userObj?.phone || '';

  // Server-side 1-free-assessment quota enforcement
  const quota = await checkUserAssessmentQuota({
    user: userObj,
    email: cleanEmail,
    mobile: normalizeMobile10(cleanMobile),
    clientProjectId,
    existingRecordId,
    memoryProjects,
  });

  if (!quota.allowed) {
    throw createQuotaExceededError(quota);
  }

  const normalizedPayload = {
    location: 'India',
    equityCr: 0,
    dscr: 0,
    feasibilityScore: 0,
    bankabilityRating: '',
    subsidyEligible: false,
    status: 'Pending Audit',
    caReviewNotes: '',
    assignedCA: '',
    dprAssignedTo: '',
    consultationAssignedTo: '',
    uploadedDocuments: [],
    documentsUploaded: false,
    assignedBank: '',
    promotersList: [],
    costComponents: [],
    meansOfFinance: null,
    checklistUploaded: false,
    checklistFileName: '',
    documents: {},
    isFunded: false,
    ...projectData,
    clientProjectId,
    email: cleanEmail || projectData.email || '',
    mobile: cleanMobile,
    userId: userId || null,
    executionJourney:
      projectData.executionJourney ||
      buildInitialJourney({
        industry: projectData.industry || '',
        projectType: projectData.projectType || '',
        projectNature: projectData.projectNature || 'Greenfield',
        location: projectData.location || 'India',
        estimatedCostCr: projectData.capexCr || 0,
        currentProjectStage: projectData.currentProjectStage || 'Project Planning',
        actorName: projectData.promoterName || userObj?.name || 'Promoter',
      }),
  };

  if (isDBConnected()) {
    try {
      // Idempotent upsert by clientProjectId with ownership verification
      if (clientProjectId) {
        const existingProject = await Project.findOne({ clientProjectId });
        if (existingProject) {
          const isOwner =
            isPrivileged ||
            (userId && String(existingProject.userId || '') === String(userId)) ||
            (cleanEmail && normalizeEmail(existingProject.email) === cleanEmail) ||
            (cleanMobile && normalizeMobile10(existingProject.mobile) === normalizeMobile10(cleanMobile));
          if (!isOwner) {
            const err = new Error('Access denied. Cannot overwrite another promoter project.');
            err.statusCode = 403;
            throw err;
          }
          Object.assign(existingProject, {
            ...projectData,
            clientProjectId,
            email: cleanEmail || existingProject.email,
            mobile: cleanMobile || existingProject.mobile,
            ...(userId ? { userId } : {}),
          });
          await existingProject.save();
          return existingProject;
        }
      }

      const project = await Project.create(normalizedPayload);

      await notificationService.createNotification({
        type: 'PROJECT_MODIFIED',
        title: 'New Greenfield Project Created',
        message: `${project.promoterName || 'Promoter'} (${project.email || 'N/A'}) created project '${project.projectName}' (₹${project.capexCr} Cr).`,
        userEmail: project.email,
        userName: project.promoterName,
        projectName: project.projectName,
        metadata: { capexCr: project.capexCr, loanCr: project.loanCr, status: project.status },
      }).catch(() => {});

      return project;
    } catch (err) {
      if (err.statusCode) throw err;
      console.warn('MongoDB create failed in createProject, using memory fallback:', err.message);
    }
  }

  // Memory fallback idempotent upsert with ownership verification
  if (clientProjectId) {
    const existingIdx = memoryProjects.findIndex(
      (p) => p.clientProjectId && p.clientProjectId === clientProjectId
    );
    if (existingIdx !== -1) {
      const existingMem = memoryProjects[existingIdx];
      const isMemOwner =
        isPrivileged ||
        (userId && String(existingMem.userId || '') === String(userId)) ||
        (cleanEmail && normalizeEmail(existingMem.email) === cleanEmail) ||
        (cleanMobile && normalizeMobile10(existingMem.mobile) === normalizeMobile10(cleanMobile));
      if (!isMemOwner) {
        const err = new Error('Access denied. Cannot overwrite another promoter project.');
        err.statusCode = 403;
        throw err;
      }
      memoryProjects[existingIdx] = {
        ...existingMem,
        ...projectData,
        clientProjectId,
        email: cleanEmail || existingMem.email,
        mobile: cleanMobile || existingMem.mobile,
        ...(userId ? { userId } : {}),
        updatedAt: new Date(),
      };
      return memoryProjects[existingIdx];
    }
  }

  const created = {
    _id: `proj_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    ...normalizedPayload,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  memoryProjects.unshift(created);

  await notificationService.createNotification({
    type: 'PROJECT_MODIFIED',
    title: 'New Greenfield Project Created',
    message: `${created.promoterName || 'Promoter'} (${created.email || 'N/A'}) created project '${created.projectName}' (₹${created.capexCr} Cr).`,
    userEmail: created.email,
    userName: created.promoterName,
    projectName: created.projectName,
    metadata: { capexCr: created.capexCr, loanCr: created.loanCr, status: created.status },
  }).catch(() => {});

  return created;
};

export const getProjectById = async (id, requester = null) => {
  if (!requester) {
    const error = new Error('Authentication required');
    error.statusCode = 401;
    throw error;
  }
  let project = null;
  if (isDBConnected()) {
    try {
      project = await Project.findById(id).lean();
    } catch (err) {}
  }
  if (!project) {
    project = memoryProjects.find((p) => String(p._id) === String(id));
  }
  if (!project) {
    const error = new Error('Project not found');
    error.statusCode = 404;
    throw error;
  }

  // Authorization check (prevent IDOR)
  if (!canAccessProjectRecord(project, requester.role, requester._id, requester.email, requester.name)) {
    const error = new Error('Access denied: You are not authorized to view this project.');
    error.statusCode = 403;
    throw error;
  }
  return project;
};

export const updateProject = async (id, rawUpdates = {}, requester = null) => {
  if (!requester) {
    const error = new Error('Authentication required');
    error.statusCode = 401;
    throw error;
  }
  if (requester?.role === 'superadmin') {
    const error = new Error('Super Admin has view-only permissions. Modifying data requires an Admin account.');
    error.statusCode = 403;
    throw error;
  }

  const updates = { ...rawUpdates };
  delete updates._id;
  delete updates.id;

  const isAdminOrPartner = ADMIN_PROJECT_ROLES.has(requester.role) || ['ca', 'dpr', 'dpr_consultant', 'prosync', 'prosync_admin'].includes(requester.role);
  const adminOnlyFields = new Set(['assignedCA', 'dprAssignedTo', 'consultationAssignedTo', 'assignedBank', 'sanctionDate', 'isFunded']);

  const allowedFields = [
    'promoterName',
    'projectName',
    'industry',
    'location',
    'email',
    'mobile',
    'capexCr',
    'loanCr',
    'equityCr',
    'dscr',
    'feasibilityScore',
    'bankabilityRating',
    'subsidyEligible',
    'status',
    'caReviewNotes',
    'assignedCA',
    'dprAssignedTo',
    'consultationAssignedTo',
    'uploadedDocuments',
    'dprFile',
    'cmaFile',
    'documentsUploaded',
    'assignedBank',
    'sanctionDate',
    'promotersList',
    'costComponents',
    'meansOfFinance',
    'checklistUploaded',
    'checklistFileName',
    'documents',
    'isFunded',
  ];

  const sanitizedUpdates = {};
  for (const field of allowedFields) {
    if (updates[field] !== undefined) {
      if (!isAdminOrPartner && (adminOnlyFields.has(field) || field === 'status' || field === 'caReviewNotes')) {
        continue;
      }
      sanitizedUpdates[field] = updates[field];
    }
  }

  if (isDBConnected()) {
    try {
      const project = await Project.findById(id);
      if (project) {
        if (!canAccessProjectRecord(project, requester.role, requester._id, requester.email, requester.name)) {
          const error = new Error('Access denied: You are not authorized to modify this project.');
          error.statusCode = 403;
          throw error;
        }
        const prevSnap = {
          status: project.status,
          dprAssignedTo: project.dprAssignedTo,
          email: project.email,
          promoterName: project.promoterName,
          projectName: project.projectName,
        };
        Object.assign(project, sanitizedUpdates);
        const saved = await project.save();
        notifyProjectDprUpdate(prevSnap, saved);
        return saved;
      }
    } catch (err) {
      if (err.statusCode) throw err;
      if (err.name === 'ValidationError') {
        err.statusCode = 400;
        throw err;
      }
    }
  }

  const idx = memoryProjects.findIndex((p) => String(p._id) === String(id));
  if (idx === -1) {
    const error = new Error('Project not found');
    error.statusCode = 404;
    throw error;
  }
  if (!canAccessProjectRecord(memoryProjects[idx], requester.role, requester._id, requester.email, requester.name)) {
    const error = new Error('Access denied: You are not authorized to modify this project.');
    error.statusCode = 403;
    throw error;
  }

  const prevSnap = { ...memoryProjects[idx] };
  memoryProjects[idx] = {
    ...memoryProjects[idx],
    ...sanitizedUpdates,
    updatedAt: new Date(),
  };
  notifyProjectDprUpdate(prevSnap, memoryProjects[idx]);
  return memoryProjects[idx];
};

export const updateProjectAudit = async (id, status, caReviewNotes, assignedCA, updates = {}, requester = null) => {
  const merged = { ...updates };
  if (status !== undefined) merged.status = status;
  if (caReviewNotes !== undefined) merged.caReviewNotes = caReviewNotes;
  if (assignedCA !== undefined) merged.assignedCA = assignedCA;

  return updateProject(id, merged, requester);
};

export const deleteProject = async (id) => {
  if (isDBConnected()) {
    try {
      const project = await Project.findByIdAndDelete(id);
      if (project) {
        await deleteDocumentsForParent({ projectId: project._id }).catch(() => {});
        return project;
      }
    } catch (err) {}
  }
  const idx = memoryProjects.findIndex((p) => String(p._id) === String(id));
  if (idx === -1) {
    const error = new Error('Project not found');
    error.statusCode = 404;
    throw error;
  }
  const removed = memoryProjects.splice(idx, 1)[0];
  return removed;
};

export default {
  getMemoryProjects,
  getProjects,
  createProject,
  getProjectById,
  updateProject,
  updateProjectAudit,
  deleteProject,
};

