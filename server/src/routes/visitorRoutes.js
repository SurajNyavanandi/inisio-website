import express from 'express';
import { authenticateUser, authorizeRoles } from '../middlewares/authMiddleware.js';
import { validateSchema, visitorTrackSchema } from '../validators/requestValidators.js';

const router = express.Router();

const visitorLogs = [];

/**
 * Track visitor page view and session
 * Route: POST /api/visitors/track
 */
router.post('/track', validateSchema(visitorTrackSchema), (req, res) => {
  const { sessionId, path: pagePath, userEmail } = req.body;
  const ip = req.ip || req.socket.remoteAddress || '127.0.0.1';
  const userAgent = String(req.headers['user-agent'] || '').slice(0, 250);

  const record = {
    id: `vis_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    sessionId: sessionId || `sess_${Date.now()}`,
    path: pagePath || '/',
    userEmail: userEmail || null,
    ip,
    userAgent,
    timestamp: new Date().toISOString(),
  };

  visitorLogs.unshift(record);
  if (visitorLogs.length > 200) {
    visitorLogs.length = 200;
  }

  return res.status(200).json({
    success: true,
    message: 'Visitor session tracked successfully',
    data: { id: record.id, sessionId: record.sessionId, path: record.path, timestamp: record.timestamp },
  });
});

/**
 * Fetch recent visitor sessions (Restricted to Admin / Super Admin)
 * Route: GET /api/visitors
 */
router.get('/', authenticateUser, authorizeRoles('admin', 'superadmin'), (req, res) => {
  return res.status(200).json({
    success: true,
    count: visitorLogs.length,
    data: visitorLogs,
  });
});

export default router;
