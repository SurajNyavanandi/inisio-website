import express from 'express';
import statController from '../controllers/statController.js';
import { authenticateUser, authorizeRoles, restrictSuperAdminViewer } from '../middlewares/authMiddleware.js';
import { validateSchema, contentCreateSchema } from '../validators/requestValidators.js';

const router = express.Router();

router.get('/', statController.getAllStats);
router.post(
  '/',
  authenticateUser,
  restrictSuperAdminViewer,
  authorizeRoles('admin'),
  validateSchema(contentCreateSchema),
  statController.createStat
);

export default router;
