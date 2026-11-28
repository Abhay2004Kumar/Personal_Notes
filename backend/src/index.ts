import { createApp } from './app';
import { connectDatabase, disconnectDatabase } from './config/db';
import { getEnv } from './config/env';

async function bootstrap(): Promise<void> {
  const env = getEnv();
  await connectDatabase(env.MONGODB_URI);

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    console.log(`[Server] PersonalNotion backend listening on http://localhost:${env.PORT}`);
    console.log(`[Storage] Provider=${env.STORAGE_PROVIDER}, UploadDir=${env.UPLOAD_DIR}`);
  });

  const shutdown = async (signal: string) => {
    console.log(`[Server] Received ${signal}, shutting down...`);
    server.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  console.error('[Bootstrap] Fatal startup error:', err);
  process.exit(1);
});
