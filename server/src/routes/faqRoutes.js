import express from 'express';
import faqController from '../controllers/faqController.js';
import { authenticateUser, authorizeRoles, restrictSuperAdminViewer } from '../middlewares/authMiddleware.js';
import { validateSchema, contentCreateSchema } from '../validators/requestValidators.js';

const router = express.Router();

router.get('/', faqController.getAllFAQs);
router.post(
  '/',
  authenticateUser,
  restrictSuperAdminViewer,
  authorizeRoles('admin'),
  validateSchema(contentCreateSchema),
  faqController.createFAQ
);

export default router;
