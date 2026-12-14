import express from 'express';
import {
  createConsultation,
  getConsultations,
  getConsultationById,
  updateConsultationStatus,
  createIntroduction,
  getIntroductions,
  updateIntroductionTrackingStatus,
} from '../controllers/consultationController.js';
import { authenticateUser, authorizeRoles, restrictSuperAdminViewer } from '../middlewares/authMiddleware.js';
import {
  validateSchema,
  consultationCreateSchema,
  statusOnlySchema,
  introductionStatusUpdateSchema,
  introductionCreateSchema,
  validateIndianPhone,
} from '../validators/requestValidators.js';

const router = express.Router();

// Consultant Introduction Discovery & Tracking (reuses consultation workflow)
router.get('/introductions', authenticateUser, getIntroductions);
router.post('/introductions', authenticateUser, validateSchema(introductionCreateSchema), createIntroduction);
router.put('/introductions/:id/status', authenticateUser, restrictSuperAdminViewer, authorizeRoles('admin', 'ca', 'prosync', 'ca_admin'), validateSchema(introductionStatusUpdateSchema), updateIntroductionTrackingStatus);

// Public booking
router.post('/', validateSchema(consultationCreateSchema), validateIndianPhone('phone'), createConsultation);

// Advisor & Admin routes (Superadmin can view, but admin/ca/prosync can update status)
router.get('/', authenticateUser, authorizeRoles('admin', 'superadmin', 'ca', 'prosync'), getConsultations);
router.get('/:id', authenticateUser, authorizeRoles('admin', 'superadmin', 'ca', 'prosync'), getConsultationById);
router.put('/:id/status', authenticateUser, restrictSuperAdminViewer, authorizeRoles('admin', 'ca', 'prosync'), validateSchema(statusOnlySchema), updateConsultationStatus);

export default router;
