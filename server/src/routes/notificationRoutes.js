import express from 'express';
import {
  getNotifications,
  createNotification,
  markAsRead,
  markAllAsRead,
  clearNotifications,
} from '../controllers/notificationController.js';
import { authenticateUser, authorizeRoles, restrictSuperAdminViewer } from '../middlewares/authMiddleware.js';
import { validateSchema, notificationCreateSchema } from '../validators/requestValidators.js';

const router = express.Router();

router.use(authenticateUser);

router.get('/', getNotifications);
router.post('/', restrictSuperAdminViewer, authorizeRoles('admin'), validateSchema(notificationCreateSchema), createNotification);
router.patch('/read-all', restrictSuperAdminViewer, markAllAsRead);
router.patch('/:id/read', restrictSuperAdminViewer, markAsRead);
router.delete('/clear-all', restrictSuperAdminViewer, authorizeRoles('admin', 'superadmin', 'admin1', 'admin2', 'admin3'), clearNotifications);

export default router;
