import dotenv from 'dotenv';
import path from 'path';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required in .env'),
  CORS_ORIGIN: z.string().default('http://localhost:3000'),
  JWT_SECRET: z
    .string()
    .min(16, 'JWT_SECRET must be at least 16 characters')
    .default('dev-only-insecure-secret-change-in-env'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  STORAGE_PROVIDER: z.enum(['local', 'cloudinary', 'cloud']).default('local'),
  UPLOAD_DIR: z.string().default('./uploads'),
  MAX_IMAGE_SIZE_MB: z.coerce.number().positive().max(50).default(10),
  CLOUDINARY_URL: z.string().optional(),
  CLOUDINARY_CLOUD_NAME: z.string().optional(),
  CLOUDINARY_API_KEY: z.string().optional(),
  CLOUDINARY_API_SECRET: z.string().optional(),
  CLOUDINARY_FOLDER: z.string().default('personal-notion'),
});

export type EnvConfig = Omit<z.infer<typeof envSchema>, 'UPLOAD_DIR'> & {
  UPLOAD_DIR: string;
};

let cachedEnv: EnvConfig | null = null;

export function getEnv(): EnvConfig {
  if (cachedEnv) {
    return cachedEnv;
  }

  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${formatted}`);
  }

  if (
    parsed.data.NODE_ENV === 'production' &&
    parsed.data.JWT_SECRET === 'dev-only-insecure-secret-change-in-env'
  ) {
    throw new Error('JWT_SECRET must be explicitly configured in production');
  }

  cachedEnv = {
    ...parsed.data,
    UPLOAD_DIR: path.resolve(process.cwd(), parsed.data.UPLOAD_DIR),
  };

  return cachedEnv;
}
