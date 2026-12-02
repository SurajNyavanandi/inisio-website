import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import Document from '../models/Document.js';
import { saveFileToGridFS, sanitizeFilename } from '../services/gridfsService.js';

dotenv.config({ path: path.resolve(process.cwd(), 'server/.env'), quiet: true });
dotenv.config({ quiet: true });

const LEGACY_STORAGE_ROOT = path.resolve(
  process.env.DOCUMENT_STORAGE_DIR || path.join(process.cwd(), 'server', 'storage', 'private')
);

async function migrate() {
  const uri = process.env.MONGO_URI || process.env.MONGODB_URI || process.env.MONGO_URL;
  if (!uri) {
    console.error('MONGO_URI is required to run GridFS migration.');
    process.exit(1);
  }

  await mongoose.connect(uri);
  console.log('Connected to MongoDB for GridFS migration...');

  const legacyDocs = await Document.find({
    $or: [{ fileId: null }, { fileId: { $exists: false } }],
  });

  console.log(`Found ${legacyDocs.length} document(s) without GridFS fileId.`);
  let migrated = 0;
  let skipped = 0;

  for (const doc of legacyDocs) {
    const safeStorageName = path.basename(doc.storageName || '');
    const filePath = safeStorageName ? path.join(LEGACY_STORAGE_ROOT, safeStorageName) : '';

    if (!filePath || !fs.existsSync(filePath)) {
      console.warn(`Skipping ${doc._id} (${doc.originalName}): local file not found.`);
      skipped += 1;
      continue;
    }

    const buffer = await fs.promises.readFile(filePath);
    const filename = sanitizeFilename(doc.filename || doc.originalName || safeStorageName);
    const stored = await saveFileToGridFS({
      buffer,
      filename,
      mimeType: doc.mimeType || 'application/octet-stream',
      metadata: {
        migratedFrom: 'local',
        documentId: String(doc._id),
      },
    });

    doc.fileId = stored.fileId;
    doc.filename = stored.filename;
    doc.storageProvider = 'gridfs';
    doc.storageName = String(stored.fileId);
    await doc.save();

    migrated += 1;
    console.log(`Migrated ${doc._id} -> GridFS ${stored.fileId} (${stored.filename})`);
  }

  console.log(`Migration complete. Migrated: ${migrated}, Skipped: ${skipped}`);
  await mongoose.connection.close();
}

migrate().catch((err) => {
  console.error('GridFS migration failed:', err);
  process.exit(1);
});
