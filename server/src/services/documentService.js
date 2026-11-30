import Document from '../models/Document.js';
import Lead from '../models/Lead.js';
import Project from '../models/Project.js';
import { persistUploadedFile, retrieveStoredFile } from '../utils/fileStorage.js';
import { isDBConnected } from '../config/db.js';

const matchesAssignment = (assignment, user, team) => {
  const assigned = String(assignment || '').trim().toLowerCase();
  const identities = [user?.email, user?.name].map((value) => String(value || '').trim().toLowerCase());
  return (
    identities.includes(assigned) ||
    assigned === team ||
    assigned.startsWith(`${team}:`) ||
    (team === 'ca' && assigned.startsWith('ca '))
  );
};

export const canAccessDocumentProject = (project, user) => {
  if (!project || !user) return false;
  if (['superadmin', 'admin'].includes(user.role)) return true;
  if (user.role === 'ca') return matchesAssignment(project.assignedCA, user, 'ca');
  if (user.role === 'dpr' || user.role === 'dpr_consultant') {
    return matchesAssignment(project.dprAssignedTo, user, 'dpr');
  }
  if (user.role === 'prosync' || user.role === 'prosync_admin') {
    return matchesAssignment(project.consultationAssignedTo, user, 'prosync');
  }
  const leadEmail = String(project.email || '').trim().toLowerCase();
  const userEmail = String(user.email || '').trim().toLowerCase();
  return String(project.userId || '') === String(user._id || '') || Boolean(leadEmail && userEmail && leadEmail === userEmail);
};

const findProjectRecord = async (id) => {
  if (!isDBConnected()) return null;
  const lead = await Lead.findById(id).catch(() => null);
  if (lead) return { type: 'lead', record: lead };
  const project = await Project.findById(id).catch(() => null);
  return project ? { type: 'project', record: project } : null;
};

export const createProjectDocument = async ({ leadId, category, file, user }) => {
  if (!isDBConnected()) {
    throw Object.assign(new Error('Document storage requires database connection'), { statusCode: 503 });
  }
  const projectRecord = await findProjectRecord(leadId);
  if (!projectRecord) throw Object.assign(new Error('Project not found'), { statusCode: 404 });

  const { type, record } = projectRecord;
  if (!canAccessDocumentProject(record, user)) {
    throw Object.assign(new Error('You are not authorized to upload to this project'), { statusCode: 403 });
  }

  const stored = await persistUploadedFile({
    localPath: file.path,
    storageName: file.filename,
    mimeType: file.mimetype,
  });

  const document = await Document.create({
    ...(type === 'lead' ? { leadId: record._id } : { projectId: record._id }),
    userId: record.userId || user._id,
    category,
    originalName: file.originalname,
    storageName: stored.key,
    storageProvider: stored.provider,
    mimeType: file.mimetype,
    size: file.size,
  });

  const uploadedAt = new Date().toISOString();
  const fileUrl = `/api/documents/${document._id}/download`;
  const documentEntry = {
    id: String(document._id),
    type: category,
    name: document.originalName,
    size: document.size,
    uploadedAt,
    fileUrl,
    status: 'Uploaded',
    dpdpConsent: true,
  };

  const uploadedDocuments = Array.isArray(record.uploadedDocuments) ? [...record.uploadedDocuments] : [];
  const existingIndex = uploadedDocuments.findIndex(
    (item) => item.type === category || item.name === document.originalName
  );
  if (existingIndex >= 0) uploadedDocuments[existingIndex] = documentEntry;
  else uploadedDocuments.unshift(documentEntry);

  record.uploadedDocuments = uploadedDocuments;
  record.documentsUploaded = true;

  if (category === 'DPR') {
    record.dprFile = { name: document.originalName, size: document.size, uploadedAt, fileUrl };
  } else if (category === 'Financial Model') {
    record.cmaFile = { name: document.originalName, size: document.size, uploadedAt, fileUrl };
  }

  await record.save();
  return document;
};

export const listProjectDocuments = async ({ leadId, user }) => {
  if (!isDBConnected()) return { offline: true, documents: [] };

  const projectRecord = await findProjectRecord(leadId);
  if (!projectRecord) throw Object.assign(new Error('Project not found'), { statusCode: 404 });
  if (!canAccessDocumentProject(projectRecord.record, user)) {
    throw Object.assign(new Error('You are not authorized to view these documents'), { statusCode: 403 });
  }

  const selector =
    projectRecord.type === 'lead' ? { leadId: projectRecord.record._id } : { projectId: projectRecord.record._id };
  const documents = await Document.find(selector).sort({ createdAt: -1 }).lean();
  return { offline: false, documents };
};

export const getDownloadableDocument = async ({ id, user }) => {
  if (!isDBConnected()) throw Object.assign(new Error('Document not found'), { statusCode: 404 });

  const document = await Document.findById(id).lean();
  if (!document) throw Object.assign(new Error('Document not found'), { statusCode: 404 });

  const projectRecord = document.projectId
    ? { record: await Project.findById(document.projectId).lean().catch(() => null) }
    : { record: await Lead.findById(document.leadId).lean().catch(() => null) };

  if (!canAccessDocumentProject(projectRecord.record, user)) {
    throw Object.assign(new Error('You are not authorized to access this document'), { statusCode: 403 });
  }

  let retrieved = null;
  try {
    retrieved = await retrieveStoredFile({
      storageProvider: document.storageProvider || 'local',
      storageName: document.storageName,
    });
  } catch {
    throw Object.assign(new Error('Document file is unavailable'), { statusCode: 404 });
  }

  if (!retrieved) throw Object.assign(new Error('Document file is unavailable'), { statusCode: 404 });
  return { document, retrieved };
};
