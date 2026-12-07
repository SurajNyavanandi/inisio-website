import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import mongoSanitize from 'express-mongo-sanitize';
import hpp from 'hpp';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import connectDB, { isDBConnected } from './config/db.js';
import apiRouter from './routes/index.js';
import visitorRoutes from './routes/visitorRoutes.js';
import { handleWebhook } from './controllers/paymentController.js';
import { generalApiLimiter } from './middlewares/rateLimitMiddleware.js';
import { httpLogger } from './utils/logger.js';
import config from './config/env.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const clientRootPath = path.resolve(__dirname, '../../client');
export const clientDistPath = path.resolve(clientRootPath, 'dist');
const clientIndexPath = path.join(clientDistPath, 'index.html');

const app = express();
app.set('trust proxy', 1);

// Security headers with scoped CSP for PDF blobs, Cloudinary assets, and Razorpay checkout
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'", 'https://checkout.razorpay.com', 'https://cdn.razorpay.com'],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', 'https://checkout.razorpay.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: ["'self'", 'data:', 'blob:', 'https://res.cloudinary.com', 'https://images.unsplash.com', 'https://cdn.razorpay.com', 'https://checkout.razorpay.com'],
        connectSrc: ["'self'", 'https://api.razorpay.com', 'https://checkout.razorpay.com', 'https://lumberjack.razorpay.com', 'https://ipapi.co'],
        frameSrc: ["'self'", 'blob:', 'https://api.razorpay.com', 'https://checkout.razorpay.com'],
        objectSrc: ["'self'", 'blob:'],
        workerSrc: ["'self'", 'blob:'],
      },
    },
    crossOriginEmbedderPolicy: false,
    frameguard: { action: 'sameorigin' },
  })
);

app.use(compression());

const allowedOrigins = config.ALLOWED_ORIGINS || [];
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      const cleanOrigin = origin.trim().replace(/\/$/, '');
      const vercelOrigin = process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL.replace(/^https?:\/\//, '')}` : '';
      if (
        (!config.isProduction && allowedOrigins.includes('*')) ||
        allowedOrigins.includes(cleanOrigin) ||
        (vercelOrigin && cleanOrigin === vercelOrigin) ||
        (process.env.VERCEL && /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(cleanOrigin))
      ) {
        return callback(null, true);
      }
      if (!config.isProduction && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(cleanOrigin)) {
        return callback(null, true);
      }
      return callback(new Error(`CORS origin denied: ${cleanOrigin}`), false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'Origin'],
    exposedHeaders: ['Content-Disposition'],
    optionsSuccessStatus: 204,
  })
);

// Razorpay webhook requires raw JSON buffer prior to express.json()
app.post('/api/payments/webhook', express.raw({ type: 'application/json' }), handleWebhook);

app.use(cookieParser());
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(mongoSanitize({ replaceWith: '_' }));
app.use(hpp());
app.use(httpLogger);

// Ensure MongoDB connection is established on serverless cold starts (e.g. Vercel Express)
app.use(async (req, res, next) => {
  if (!isDBConnected() && process.env.NODE_ENV !== 'test') {
    await connectDB().catch(() => null);
  }
  next();
});

app.get('/health', (req, res) => {
  if (isDBConnected()) {
    return res.status(200).json({
      status: 'healthy',
      database: 'connected',
      timestamp: new Date().toISOString(),
    });
  }
  if (config.ALLOW_MEMORY_FALLBACK) {
    return res.status(200).json({
      status: 'degraded',
      database: 'memory_fallback',
      timestamp: new Date().toISOString(),
    });
  }
  return res.status(503).json({
    status: 'unhealthy',
    database: 'disconnected',
    timestamp: new Date().toISOString(),
  });
});

app.use('/api', generalApiLimiter, apiRouter);
app.use('/api/visitors', generalApiLimiter, visitorRoutes);
app.use('/visitors', generalApiLimiter, visitorRoutes);

export function mountStaticClient() {
  if (fs.existsSync(clientDistPath)) {
    app.use(
      express.static(clientDistPath, {
        setHeaders: (res, filePath) => {
          if (path.basename(filePath) === 'index.html') {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
            res.setHeader('Pragma', 'no-cache');
            res.setHeader('Expires', '0');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );
    app.get('*', (req, res, next) => {
      if (
        req.path.startsWith('/api') ||
        req.path === '/health' ||
        req.path.startsWith('/visitors') ||
        req.path.startsWith('/assets/') ||
        /\.[a-z0-9]+$/i.test(req.path)
      ) {
        return next();
      }
      if (fs.existsSync(clientIndexPath)) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
        return res.sendFile(clientIndexPath);
      }
      return next();
    });
  } else {
    app.get('/', (req, res) => {
      res.json({
        service: 'Inisio Greenfield Advisory & Debt Syndication API',
        status: 'active',
        health: '/health',
        version: '1.0.0',
      });
    });
  }
}

export default app;
