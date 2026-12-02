import express from 'express';
import { authenticateUser, restrictSuperAdminViewer } from '../middlewares/authMiddleware.js';
import { upload, verifyFileContent } from '../middlewares/uploadMiddleware.js';
import {
  uploadDocument,
  listDocuments,
  downloadDocument,
  deleteDocument,
} from '../controllers/documentController.js';

const router = express.Router();

router.use(authenticateUser);

router.post('/upload', restrictSuperAdminViewer, upload.single('file'), verifyFileContent, uploadDocument);
router.get('/project/:leadId', listDocuments);
router.get('/:id/download', downloadDocument);
router.delete('/:id', restrictSuperAdminViewer, deleteDocument);

export default router;
