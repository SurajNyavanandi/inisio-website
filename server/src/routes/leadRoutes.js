import express from 'express';
import {
  getLeads,
  createLead,
  getLeadById,
  updateLead,
  deleteLead,
  clearAllLeads,
  assignLead,
  updateLeadProgress,
  requestPromoterFundAssistance,
  getJourneyTemplates,
  getLeadJourney,
  updateLeadJourney,
} from '../controllers/leadController.js';
import { authenticateUser, authorizeRoles, restrictSuperAdminViewer, optionalAuth } from '../middlewares/authMiddleware.js';
import {
  validateSchema,
  leadCreateSchema,
  leadUpdateSchema,
  leadAssignSchema,
  leadProgressSchema,
  journeyActionSchema,
  promoterFundAssistanceSchema,
  validateIndianPhone,
} from '../validators/requestValidators.js';

const router = express.Router();

// Execution journey configurable templates (placed before /:id)
router.get('/journey-templates', optionalAuth, getJourneyTemplates);

// Public submission
router.post('/', optionalAuth, validateSchema(leadCreateSchema), validateIndianPhone('mobile'), createLead);
router.post('/promoter-fund-assistance', optionalAuth, validateSchema(promoterFundAssistanceSchema), requestPromoterFundAssistance);

// Lead retrieval & management (Authenticated - scoped by role: Admins, CAs, DPR, Prosync, or own leads for user)
router.get('/', authenticateUser, getLeads);
router.get('/:id/journey', authenticateUser, getLeadJourney);
router.put('/:id/journey', authenticateUser, restrictSuperAdminViewer, validateSchema(journeyActionSchema), updateLeadJourney);
router.get('/:id', authenticateUser, getLeadById);
router.put('/:id/assignment', authenticateUser, restrictSuperAdminViewer, authorizeRoles('admin'), validateSchema(leadAssignSchema), assignLead);
router.put('/:id/progress', authenticateUser, restrictSuperAdminViewer, authorizeRoles('admin', 'ca', 'dpr', 'prosync', 'user'), validateSchema(leadProgressSchema), updateLeadProgress);
router.put('/:id', authenticateUser, restrictSuperAdminViewer, validateSchema(leadUpdateSchema), validateIndianPhone('mobile'), updateLead);
router.delete('/clear-all', authenticateUser, restrictSuperAdminViewer, authorizeRoles('admin'), clearAllLeads);
router.delete('/:id', authenticateUser, restrictSuperAdminViewer, authorizeRoles('admin'), deleteLead);

export default router;
