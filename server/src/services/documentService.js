import fs from 'fs';
import path from 'path';
import Document from '../models/Document.js';
import Lead from '../models/Lead.js';
import Project from '../models/Project.js';
import { isDBConnected } from '../config/db.js';
import {
  saveFileToGridFS,
  getGridFSFileInfo,
  openGridFSDownloadStream,
  deleteFileFromGridFS,
  sanitizeFilename,
} from './gridfsService.js';

const LEGACY_STORAGE_ROOT = path.resolve(
  process.env.DOCUMENT_STORAGE_DIR || path.join(process.cwd(), 'server', 'storage', 'private')
);

const matchesAssignment = (assignment, user, team) => {
  const assigned = String(assignment || '').trim().toLowerCase();
  if (!assigned) return false;
  if (team === 'ca') {
    const email = String(user?.email || '').trim().toLowerCase();
    return Boolean(email && (assigned === email || assigned === `ca:${email}`));
  }
  const identities = [user?.email, user?.name]
    .map((value) => String(value || '').trim().toLowerCase())
    .filter(Boolean);
  return (
    identities.includes(assigned) ||
    assigned === team ||
    assigned.startsWith(`${team}:`)
  );
};

export const canAccessDocumentProject = (project, user) => {
  if (!project || !user) return false;
  if (['superadmin', 'admin', 'admin1', 'admin2', 'admin3'].includes(user.role)) return true;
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

const isOwnerOrAdmin = (document, projectRecord, user) => {
  if (!user) return false;
  if (['superadmin', 'admin', 'admin1', 'admin2', 'admin3'].includes(user.role)) return true;
  if (document?.userId && String(document.userId) === String(user._id || '')) return true;
  if (projectRecord) {
    const leadEmail = String(projectRecord.email || '').trim().toLowerCase();
    const userEmail = String(user.email || '').trim().toLowerCase();
    if (String(projectRecord.userId || '') === String(user._id || '')) return true;
    if (leadEmail && userEmail && leadEmail === userEmail) return true;
  }
  return false;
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

  const safeName = sanitizeFilename(file.originalname);
  const stored = await saveFileToGridFS({
    buffer: file.buffer,
    filename: safeName,
    mimeType: file.mimetype,
    metadata: {
      ...(type === 'lead' ? { leadId: String(record._id) } : { projectId: String(record._id) }),
      userId: String(record.userId || user._id),
      category,
    },
  });

  const document = await Document.create({
    ...(type === 'lead' ? { leadId: record._id } : { projectId: record._id }),
    userId: record.userId || user._id,
    category,
    fileId: stored.fileId,
    filename: stored.filename,
    originalName: stored.filename,
    storageName: String(stored.fileId),
    storageProvider: 'gridfs',
    mimeType: stored.mimeType,
    size: stored.size,
  });

  const uploadedAt = new Date().toISOString();
  const fileUrl = `/api/documents/${document._id}/download`;
  const documentEntry = {
    id: String(document._id),
    fileId: String(stored.fileId),
    type: category,
    name: stored.filename,
    mimeType: stored.mimeType,
    size: stored.size,
    uploadedAt,
    fileUrl,
    status: 'Uploaded',
    dpdpConsent: true,
  };

  const uploadedDocuments = Array.isArray(record.uploadedDocuments) ? [...record.uploadedDocuments] : [];
  const existingIndex = uploadedDocuments.findIndex(
    (item) => item.type === category || item.name === stored.filename
  );
  if (existingIndex >= 0) uploadedDocuments[existingIndex] = documentEntry;
  else uploadedDocuments.unshift(documentEntry);

  record.uploadedDocuments = uploadedDocuments;
  record.documentsUploaded = true;

  if (category === 'DPR') {
    record.dprFile = { name: stored.filename, size: stored.size, uploadedAt, fileUrl };
  } else if (category === 'Financial Model') {
    record.cmaFile = { name: stored.filename, size: stored.size, uploadedAt, fileUrl };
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
    ? await Project.findById(document.projectId).lean().catch(() => null)
    : await Lead.findById(document.leadId).lean().catch(() => null);

  if (!canAccessDocumentProject(projectRecord, user) && !isOwnerOrAdmin(document, projectRecord, user)) {
    throw Object.assign(new Error('You are not authorized to access this document'), { statusCode: 403 });
  }

  if (document.fileId) {
    const fileInfo = await getGridFSFileInfo(document.fileId);
    if (!fileInfo) {
      throw Object.assign(new Error('Document file not found in GridFS'), { statusCode: 404 });
    }
    return {
      document,
      provider: 'gridfs',
      stream: openGridFSDownloadStream(document.fileId),
    };
  }

  // Legacy local disk fallback for unmigrated records
  if (document.storageName) {
    const legacyPath = path.join(LEGACY_STORAGE_ROOT, path.basename(document.storageName));
    if (fs.existsSync(legacyPath)) {
      return {
        document,
        provider: 'local',
        filePath: legacyPath,
      };
    }
  }

  throw Object.assign(new Error('Document file is unavailable'), { statusCode: 404 });
};

export const deleteProjectDocument = async ({ id, user }) => {
  if (!isDBConnected()) throw Object.assign(new Error('Database connection required'), { statusCode: 503 });

  const document = await Document.findById(id);
  if (!document) throw Object.assign(new Error('Document not found'), { statusCode: 404 });

  const parentModel = document.projectId ? Project : Lead;
  const parentId = document.projectId || document.leadId;
  const projectRecord = parentId ? await parentModel.findById(parentId).catch(() => null) : null;

  if (!isOwnerOrAdmin(document, projectRecord, user)) {
    throw Object.assign(new Error('Only the document owner or an admin can delete this file'), { statusCode: 403 });
  }

  if (document.fileId) {
    await deleteFileFromGridFS(document.fileId);
  } else if (document.storageName) {
    const legacyPath = path.join(LEGACY_STORAGE_ROOT, path.basename(document.storageName));
    await fs.promises.unlink(legacyPath).catch(() => {});
  }

  if (projectRecord && Array.isArray(projectRecord.uploadedDocuments)) {
    projectRecord.uploadedDocuments = projectRecord.uploadedDocuments.filter(
      (item) => String(item.id) !== String(document._id)
    );
    projectRecord.documentsUploaded = projectRecord.uploadedDocuments.length > 0;
    await projectRecord.save().catch(() => {});
  }

  await document.deleteOne();
  return { deletedId: String(document._id), fileId: document.fileId ? String(document.fileId) : null };
};

/**
 * Deletes all Document records and their GridFS files when a parent Lead or Project is deleted.
 */
export const deleteDocumentsForParent = async ({ leadId = null, projectId = null } = {}) => {
  if (!isDBConnected() || (!leadId && !projectId)) return 0;

  const query = leadId ? { leadId } : { projectId };
  const docs = await Document.find(query).select('_id fileId storageName').lean();
  if (!docs.length) return 0;

  await Promise.all(
    docs.map(async (doc) => {
      if (doc.fileId) {
        await deleteFileFromGridFS(doc.fileId).catch(() => {});
      } else if (doc.storageName) {
        const legacyPath = path.join(LEGACY_STORAGE_ROOT, path.basename(doc.storageName));
        await fs.promises.unlink(legacyPath).catch(() => {});
      }
    })
  );

  await Document.deleteMany(query);
  return docs.length;
};
