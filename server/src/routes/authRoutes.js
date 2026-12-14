import express from 'express';
import {
  register,
  login,
  adminLogin,
  refreshSession,
  logout,
  logoutAll,
  changePassword,
  verifyEmail,
  getMe,
  updateProfile,
  forgotPassword,
  verifyOtp,
  resetPassword,
  sendVerificationOtp,
} from '../controllers/authController.js';
import { authenticateUser, optionalAuth } from '../middlewares/authMiddleware.js';
import {
  validateSchema,
  registerSchema,
  loginSchema,
  adminLoginSchema,
  otpVerifySchema,
  emailOnlySchema,
  resetPasswordSchema,
  changePasswordSchema,
  updateProfileSchema,
  validateIndianPhone,
} from '../validators/requestValidators.js';
import { authLimiter, otpLimiter } from '../middlewares/rateLimitMiddleware.js';

const router = express.Router();

// Public authentication routes (Rate limited + Schema validated)
router.post('/register', authLimiter, validateSchema(registerSchema), validateIndianPhone('phone'), register);
router.post('/login', authLimiter, validateSchema(loginSchema), login);
router.post('/admin-login', authLimiter, validateSchema(adminLoginSchema), adminLogin);
router.post('/refresh', authLimiter, refreshSession);
router.post('/logout', optionalAuth, logout);

// OTP routes (Strict rate limiting)
router.post('/verify-email', otpLimiter, validateSchema(otpVerifySchema), verifyEmail);
router.post('/verify-otp', otpLimiter, validateSchema(otpVerifySchema), verifyOtp);
router.post('/forgot-password', otpLimiter, validateSchema(emailOnlySchema), forgotPassword);
router.post('/reset-password', otpLimiter, validateSchema(resetPasswordSchema), resetPassword);
router.post('/send-verification', otpLimiter, validateSchema(emailOnlySchema), sendVerificationOtp);
router.post('/send-verification-otp', otpLimiter, validateSchema(emailOnlySchema), sendVerificationOtp);
router.post('/resend-verification', otpLimiter, validateSchema(emailOnlySchema), sendVerificationOtp);

// Protected routes
router.get('/me', authenticateUser, getMe);
router.post('/logout-all', authenticateUser, logoutAll);
router.put('/change-password', authenticateUser, validateSchema(changePasswordSchema), changePassword);
router.put('/profile', authenticateUser, validateSchema(updateProfileSchema), validateIndianPhone('phone'), updateProfile);

export default router;
