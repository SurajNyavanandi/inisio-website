import path from 'path';
import multer from 'multer';
import { fileTypeFromBuffer } from 'file-type';
import { sendError } from '../utils/responseHandler.js';
import { sanitizeFilename } from '../services/gridfsService.js';

export const MAX_UPLOAD_SIZE_BYTES = Number(process.env.MAX_UPLOAD_SIZE_MB || 10) * 1024 * 1024;

export const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/zip',
  'application/x-cfb',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export const ALLOWED_EXTENSIONS = new Set([
  '.pdf',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.ppt',
  '.pptx',
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
]);

export const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_SIZE_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    file.originalname = sanitizeFilename(file.originalname);
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext) || !ALLOWED_MIME_TYPES.has(file.mimetype)) {
      const err = new Error('Invalid file type. Only PDF, Office documents (DOC/DOCX/XLS/XLSX/PPT/PPTX), and PNG/JPG/WEBP images are permitted.');
      err.statusCode = 400;
      return cb(err, false);
    }
    cb(null, true);
  },
});

/**
 * Validates actual binary content (e.g. %PDF header or magic bytes) of uploaded buffer.
 */
export const verifyFileContent = async (req, res, next) => {
  if (!req.file) return next();

  const buf = req.file.buffer;
  if (!Buffer.isBuffer(buf) || buf.length === 0) {
    return sendError(res, 'Uploaded file is empty.', 400);
  }

  try {
    const ext = path.extname(req.file.originalname || '').toLowerCase();
    if (ext === '.pdf' || req.file.mimetype === 'application/pdf') {
      const header = buf.subarray(0, 5).toString('ascii');
      if (header !== '%PDF-') {
        return sendError(res, 'Invalid PDF file header (%PDF- signature missing).', 400);
      }
    }

    const detected = await fileTypeFromBuffer(buf);
    if (!detected || !ALLOWED_MIME_TYPES.has(detected.mime)) {
      return sendError(res, 'Uploaded file binary signature does not match an allowed format.', 400);
    }
    next();
  } catch {
    return sendError(res, 'Failed to inspect uploaded file content.', 400);
  }
};

export default {
  upload,
  verifyFileContent,
};
