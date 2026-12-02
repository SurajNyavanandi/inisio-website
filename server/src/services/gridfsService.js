import path from 'path';
import { Readable } from 'stream';
import mongoose from 'mongoose';

const DEFAULT_BUCKET_NAME = (process.env.GRIDFS_BUCKET_NAME || 'documents').trim() || 'documents';

/**
 * Returns an initialized GridFSBucket backed by mongoose.connection.db.
 */
export const getGridFSBucket = (bucketName = DEFAULT_BUCKET_NAME) => {
  const db = mongoose.connection?.db;
  if (!db || mongoose.connection.readyState !== 1) {
    const err = new Error('MongoDB connection is not active for GridFS operations.');
    err.statusCode = 503;
    throw err;
  }
  return new mongoose.mongo.GridFSBucket(db, { bucketName });
};

/**
 * Sanitizes an uploaded filename to prevent path traversal and header injection.
 */
export const sanitizeFilename = (originalName = 'file') => {
  const base = path.basename(String(originalName || 'file'));
  const cleaned = base.replace(/[^\w.\-() ]+/g, '_').replace(/\s+/g, '_').slice(0, 180);
  return cleaned || `file_${Date.now()}`;
};

/**
 * Saves a Buffer into MongoDB GridFS and returns { fileId, filename, mimeType, size }.
 */
export const saveFileToGridFS = async ({ buffer, filename, mimeType, metadata = {} }) => {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    const err = new Error('Empty file buffer cannot be saved to GridFS.');
    err.statusCode = 400;
    throw err;
  }

  const bucket = getGridFSBucket();
  const safeName = sanitizeFilename(filename);

  return new Promise((resolve, reject) => {
    const uploadStream = bucket.openUploadStream(safeName, {
      contentType: mimeType || 'application/octet-stream',
      metadata: {
        ...metadata,
        originalName: safeName,
        mimeType: mimeType || 'application/octet-stream',
      },
    });

    uploadStream.on('error', (err) => reject(err));
    uploadStream.on('finish', () => {
      resolve({
        fileId: uploadStream.id,
        filename: safeName,
        mimeType: mimeType || 'application/octet-stream',
        size: buffer.length,
      });
    });

    Readable.from(buffer).pipe(uploadStream);
  });
};

/**
 * Fetches GridFS file metadata from `<bucket>.files`.
 */
export const getGridFSFileInfo = async (fileId) => {
  const bucket = getGridFSBucket();
  const objectId =
    fileId instanceof mongoose.Types.ObjectId
      ? fileId
      : mongoose.Types.ObjectId.isValid(fileId)
        ? new mongoose.Types.ObjectId(fileId)
        : null;

  if (!objectId) return null;

  const files = await bucket.find({ _id: objectId }).limit(1).toArray();
  return files[0] || null;
};

/**
 * Opens a readable download stream for a GridFS file.
 */
export const openGridFSDownloadStream = (fileId) => {
  const bucket = getGridFSBucket();
  const objectId =
    fileId instanceof mongoose.Types.ObjectId
      ? fileId
      : new mongoose.Types.ObjectId(fileId);
  return bucket.openDownloadStream(objectId);
};

/**
 * Deletes a file from GridFS by ObjectId. Ignores missing file errors cleanly.
 */
export const deleteFileFromGridFS = async (fileId) => {
  if (!fileId) return false;
  const bucket = getGridFSBucket();
  const objectId =
    fileId instanceof mongoose.Types.ObjectId
      ? fileId
      : mongoose.Types.ObjectId.isValid(fileId)
        ? new mongoose.Types.ObjectId(fileId)
        : null;

  if (!objectId) return false;

  try {
    await bucket.delete(objectId);
    return true;
  } catch (err) {
    if (/FileNotFound/i.test(String(err?.message || ''))) {
      return false;
    }
    throw err;
  }
};

export default {
  getGridFSBucket,
  sanitizeFilename,
  saveFileToGridFS,
  getGridFSFileInfo,
  openGridFSDownloadStream,
  deleteFileFromGridFS,
};
