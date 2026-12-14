import express from 'express';
import {
  getGatewayConfig,
  getMembershipSummary,
  createCheckoutOrder,
  verifyPaymentSignature,
  getPaymentHistory,
  getPaymentById,
  getOrderStatus,
  handleWebhook,
} from '../controllers/paymentController.js';
import { authenticateUser, optionalAuth } from '../middlewares/authMiddleware.js';
import { paymentLimiter } from '../middlewares/rateLimitMiddleware.js';
import {
  validateSchema,
  createOrderSchema,
  verifyPaymentSchema,
} from '../validators/requestValidators.js';

const router = express.Router();

// Public gateway configuration
router.get('/config', getGatewayConfig);

// Authoritative membership status & quota summary
router.get('/membership-summary', optionalAuth, getMembershipSummary);

// Create checkout order (Authenticated)
router.post('/create-order', paymentLimiter, authenticateUser, validateSchema(createOrderSchema), createCheckoutOrder);

// Verify signature and fulfill payment (Authenticated)
router.post('/verify-signature', paymentLimiter, authenticateUser, validateSchema(verifyPaymentSchema), verifyPaymentSignature);

// Payment history (Authenticated - strictly scoped by user or admin)
router.get('/history', authenticateUser, getPaymentHistory);

// Order status check for recovery after network drop / refresh
router.get('/order-status/:orderId', authenticateUser, getOrderStatus);

// Single transaction lookup (Authenticated - verified ownership)
router.get('/:id', authenticateUser, getPaymentById);

// Razorpay Webhook endpoint
router.post('/webhook', handleWebhook);

export default router;
