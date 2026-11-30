import express from 'express';
import testimonialController from '../controllers/testimonialController.js';
import { authenticateUser, authorizeRoles, restrictSuperAdminViewer } from '../middlewares/authMiddleware.js';
import { validateSchema, contentCreateSchema } from '../validators/requestValidators.js';

const router = express.Router();

router.get('/', testimonialController.getAllTestimonials);
router.post(
  '/',
  authenticateUser,
  restrictSuperAdminViewer,
  authorizeRoles('admin'),
  validateSchema(contentCreateSchema),
  testimonialController.createTestimonial
);

export default router;
