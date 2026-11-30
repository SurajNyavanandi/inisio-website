import { sendError, sendSuccess } from '../utils/responseHandler.js';
import {
  createProjectDocument,
  listProjectDocuments,
  getDownloadableDocument,
} from '../services/documentService.js';

export const uploadDocument = async (req, res, next) => {
  try {
    const { leadId, category } = req.body;
    if (!leadId || !category || !req.file) {
      return sendError(res, 'leadId, category, and a file are required', 400);
    }
    const document = await createProjectDocument({ leadId, category, file: req.file, user: req.user });
    return sendSuccess(res, document, 'Document uploaded securely', 201);
  } catch (error) {
    if (error.statusCode) return sendError(res, error.message, error.statusCode);
    next(error);
  }
};

export const listDocuments = async (req, res, next) => {
  try {
    const { offline, documents } = await listProjectDocuments({ leadId: req.params.leadId, user: req.user });
    return sendSuccess(res, documents, offline ? 'Documents retrieved (offline fallback)' : 'Documents retrieved');
  } catch (error) {
    if (error.statusCode) return sendError(res, error.message, error.statusCode);
    next(error);
  }
};

export const downloadDocument = async (req, res, next) => {
  try {
    const { document, retrieved } = await getDownloadableDocument({ id: req.params.id, user: req.user });
    if (retrieved.provider === 's3' && retrieved.buffer) {
      res.setHeader('Content-Type', document.mimeType || 'application/octet-stream');
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(document.originalName)}"`);
      return res.send(retrieved.buffer);
    }

    return res.download(
      retrieved.filePath,
      document.originalName,
      { headers: { 'Content-Type': document.mimeType || 'application/octet-stream' } },
      (error) => {
        if (error && !res.headersSent) next(error);
      }
    );
  } catch (error) {
    if (error.statusCode) return sendError(res, error.message, error.statusCode);
    next(error);
  }
};
