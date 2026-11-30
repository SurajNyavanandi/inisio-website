import express from 'express';
import {
  getProjects,
  getProjectById,
  createProject,
  updateProject,
  updateProjectAudit,
  deleteProject,
} from '../controllers/projectController.js';
import { authenticateUser, authorizeRoles, restrictSuperAdminViewer, optionalAuth } from '../middlewares/authMiddleware.js';
import { validateSchema, projectCreateSchema } from '../validators/requestValidators.js';

const router = express.Router();

router.get('/', authenticateUser, getProjects);
router.get('/:id', authenticateUser, getProjectById);
router.post('/', optionalAuth, validateSchema(projectCreateSchema), createProject);
router.put('/:id', authenticateUser, restrictSuperAdminViewer, authorizeRoles('admin'), updateProject);
router.put('/:id/audit', authenticateUser, restrictSuperAdminViewer, authorizeRoles('admin', 'ca'), updateProjectAudit);
router.delete('/:id', authenticateUser, restrictSuperAdminViewer, authorizeRoles('admin'), deleteProject);

export default router;
