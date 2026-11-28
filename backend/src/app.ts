import cors from 'cors';
import express, { Express } from 'express';
import fs from 'fs';
import { getEnv } from './config/env';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { createApiRouter } from './routes';

export function createApp(): Express {
  const env = getEnv();
  const app = express();

  const allowedOrigins = env.CORS_ORIGIN.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin: allowedOrigins.length === 1 ? allowedOrigins[0] : allowedOrigins,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '2mb' }));

  fs.mkdirSync(env.UPLOAD_DIR, { recursive: true });
  app.use('/uploads', express.static(env.UPLOAD_DIR));

  app.use('/api', createApiRouter());

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
