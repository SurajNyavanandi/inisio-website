import express from 'express';
import blogController from '../controllers/blogController.js';
import { authenticateUser, authorizeRoles, restrictSuperAdminViewer } from '../middlewares/authMiddleware.js';
import { validateSchema, contentCreateSchema } from '../validators/requestValidators.js';

const router = express.Router();

router.get('/', blogController.getAllBlogs);
router.get('/:slug', blogController.getBlogBySlug);
router.post(
  '/',
  authenticateUser,
  restrictSuperAdminViewer,
  authorizeRoles('admin'),
  validateSchema(contentCreateSchema),
  blogController.createBlog
);

export default router;
