import express from 'express';
import {
  createEnquiry,
  getEnquiries,
  getEnquiryDetails,
  updateEnquiry,
  deleteEnquiry,
  updateMessageStatus,
} from '../controllers/contactController.js';
import { authenticateUser, authorizeRoles, restrictSuperAdminViewer } from '../middlewares/authMiddleware.js';
import { validateSchema, contactEnquirySchema, contactUpdateSchema } from '../validators/requestValidators.js';

const router = express.Router();

/**
 * Public Route
 * POST /api/contact
 */
router.post('/', validateSchema(contactEnquirySchema), createEnquiry);

/**
 * Admin Routes
 * Protected with Authentication & Role-based Authorization
 */
const allowedAdminRoles = ['admin', 'superadmin', 'ca', 'prosync'];

router.get('/', authenticateUser, authorizeRoles(...allowedAdminRoles), getEnquiries);
router.get('/:id', authenticateUser, authorizeRoles(...allowedAdminRoles), getEnquiryDetails);
router.put('/:id', authenticateUser, restrictSuperAdminViewer, authorizeRoles(...allowedAdminRoles), validateSchema(contactUpdateSchema), updateEnquiry);
router.put('/:id/status', authenticateUser, restrictSuperAdminViewer, authorizeRoles(...allowedAdminRoles), validateSchema(contactUpdateSchema), updateMessageStatus);
router.delete('/:id', authenticateUser, restrictSuperAdminViewer, authorizeRoles(...allowedAdminRoles), deleteEnquiry);

export default router;
