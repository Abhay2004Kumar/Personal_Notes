import multer from 'multer';
import { getEnv } from '../config/env';
import { AppError } from './errorHandler';

const ALLOWED_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);

export function createImageUploadMiddleware() {
  const env = getEnv();

  return multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: Math.round(env.MAX_IMAGE_SIZE_MB * 1024 * 1024),
      files: 1,
    },
    fileFilter: (_req, file, callback) => {
      if (!ALLOWED_IMAGE_MIMES.has(file.mimetype.toLowerCase())) {
        callback(
          new AppError(
            400,
            'INVALID_IMAGE_TYPE',
            `Unsupported image type "${file.mimetype}". Allowed: PNG, JPEG, WEBP, GIF.`
          )
        );
        return;
      }
      callback(null, true);
    },
  });
}
