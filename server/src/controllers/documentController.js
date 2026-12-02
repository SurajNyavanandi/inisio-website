import { sendError, sendSuccess } from '../utils/responseHandler.js';
import {
  createProjectDocument,
  listProjectDocuments,
  getDownloadableDocument,
  deleteProjectDocument,
} from '../services/documentService.js';
import { sanitizeFilename } from '../services/gridfsService.js';

export const uploadDocument = async (req, res, next) => {
  try {
    const { leadId, category } = req.body;
    if (!leadId || !category || !req.file) {
      return sendError(res, 'leadId, category, and a file are required', 400);
    }
    const document = await createProjectDocument({ leadId, category, file: req.file, user: req.user });
    return sendSuccess(res, document, 'Document uploaded securely to GridFS', 201);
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
    const result = await getDownloadableDocument({ id: req.params.id, user: req.user });
    const { document } = result;
    const safeName = sanitizeFilename(document.filename || document.originalName || 'document');
    const forceDownload = req.query.download === '1' || req.query.download === 'true';
    const disposition = forceDownload ? 'attachment' : 'inline';

    res.setHeader('Content-Type', document.mimeType || 'application/octet-stream');
    res.setHeader('Content-Disposition', `${disposition}; filename="${encodeURIComponent(safeName)}"`);
    if (document.size) {
      res.setHeader('Content-Length', String(document.size));
    }

    if (result.provider === 'gridfs' && result.stream) {
      result.stream.on('error', (err) => {
        if (!res.headersSent) next(err);
      });
      return result.stream.pipe(res);
    }

    return res.download(
      result.filePath,
      safeName,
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

export const deleteDocument = async (req, res, next) => {
  try {
    const result = await deleteProjectDocument({ id: req.params.id, user: req.user });
    return sendSuccess(res, result, 'Document deleted from GridFS');
  } catch (error) {
    if (error.statusCode) return sendError(res, error.message, error.statusCode);
    next(error);
  }
};
