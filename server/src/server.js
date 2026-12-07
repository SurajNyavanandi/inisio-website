import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import mongoose from 'mongoose';
import connectDB from './config/db.js';
import config from './config/env.js';
import app, { clientRootPath, mountStaticClient } from './app.js';
import { notFound, errorHandler } from './middlewares/errorMiddleware.js';
import logger from './utils/logger.js';
import { getEmailSenderStatus } from './utils/emailService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const serverEnvPath = fs.existsSync(path.resolve(__dirname, '../.env'))
  ? path.resolve(__dirname, '../.env')
  : fs.existsSync(path.resolve(process.cwd(), 'server/.env'))
  ? path.resolve(process.cwd(), 'server/.env')
  : path.resolve(process.cwd(), '.env');

dotenv.config({ path: serverEnvPath, quiet: true });

const PORT = config.PORT;
let server = null;
let viteServer = null;

async function startServer() {
  const dbConn = await connectDB().catch(() => null);
  if (config.isProduction && !config.ALLOW_MEMORY_FALLBACK && !dbConn) {
    logger.error('FATAL: Cannot start server in production without an active MongoDB connection.');
    process.exit(1);
  }

  getEmailSenderStatus()
    .then((status) => {
      if (status.configured) {
        logger.info(
          `[Resend] Startup sender: '${status.activeSender}' | Verified domain: ${status.verifiedDomain || 'pending verification'}`
        );
      }
    })
    .catch(() => {});

  let mountedVite = false;
  if (!config.isProduction && process.env.DISABLE_EMBEDDED_VITE !== 'true') {
    try {
      const viteEntryCandidates = [
        path.join(clientRootPath, 'node_modules/vite/dist/node/index.js'),
        path.resolve(__dirname, '../../node_modules/vite/dist/node/index.js'),
      ];
      const viteEntry = viteEntryCandidates.find((p) => fs.existsSync(p));

      if (viteEntry) {
        const { createServer: createViteServer } = await import(pathToFileURL(viteEntry).href);
        viteServer = await createViteServer({
          root: clientRootPath,
          configFile: path.join(clientRootPath, 'vite.config.ts'),
          server: { middlewareMode: true, hmr: false, allowedHosts: true },
          appType: 'spa',
        });

        app.use((req, res, next) => {
          if (req.path.startsWith('/api') || req.path === '/health' || req.path.startsWith('/visitors')) {
            return next();
          }
          return viteServer.middlewares(req, res, next);
        });

        mountedVite = true;
        logger.info('Vite development middleware mounted on Express');
      }
    } catch (err) {
      logger.warn(`Vite dev middleware unavailable (${err.message}); falling back to static client/dist`);
    }
  }

  if (!mountedVite) {
    mountStaticClient();
  }

  app.use(notFound);
  app.use(errorHandler);

  server = app.listen(PORT, '0.0.0.0', () => {
    const addr = server.address();
    const actualPort = typeof addr === 'object' && addr ? addr.port : PORT;
    logger.info(`Inisio Server REST API running on port ${actualPort} (${config.NODE_ENV})`);
    logger.info(`Health Check: http://localhost:${actualPort}/health`);
  });
}

const isVercelRuntime = process.env.VERCEL === '1' || Boolean(process.env.VERCEL_ENV);

if (isVercelRuntime) {
  app.use(notFound);
  app.use(errorHandler);
} else if (process.env.NODE_ENV !== 'test') {
  startServer().catch((err) => {
    logger.error(`Failed to start server: ${err.message}`, { stack: err.stack });
    process.exit(1);
  });
} else {
  mountStaticClient();
  app.use(notFound);
  app.use(errorHandler);
}

const handleGracefulShutdown = async (signal) => {
  logger.info(`Received ${signal}. Starting graceful shutdown...`);
  if (viteServer) {
    try {
      await viteServer.close();
    } catch {}
  }
  if (server) {
    server.close(async () => {
      try {
        await mongoose.connection.close();
      } catch (err) {
        logger.error(`Error closing MongoDB connection: ${err.message}`);
      }
      process.exit(0);
    });
  } else {
    process.exit(0);
  }
};

process.on('SIGTERM', () => handleGracefulShutdown('SIGTERM'));
process.on('SIGINT', () => handleGracefulShutdown('SIGINT'));
process.on('unhandledRejection', (reason, promise) => {
  logger.error('Unhandled Promise Rejection:', { reason, promise });
});
process.on('uncaughtException', (err) => {
  logger.error(`Uncaught Exception: ${err.message}`, { stack: err.stack });
  process.exit(1);
});

export default app;
