import { getEnv } from '../../config/env';
import { CloudinaryStorageAdapter } from './CloudinaryStorageAdapter';
import { LocalStorageAdapter } from './LocalStorageAdapter';
import { StorageAdapter } from './StorageAdapter';

export type { StorageAdapter, StoredImageResult, UploadedImageInput } from './StorageAdapter';

let storageInstance: StorageAdapter | null = null;

export function getStorageAdapter(): StorageAdapter {
  if (storageInstance) {
    return storageInstance;
  }

  const env = getEnv();
  if (env.STORAGE_PROVIDER === 'cloudinary' || env.STORAGE_PROVIDER === 'cloud') {
    storageInstance = new CloudinaryStorageAdapter({
      cloudinaryUrl: env.CLOUDINARY_URL,
      cloudName: env.CLOUDINARY_CLOUD_NAME,
      apiKey: env.CLOUDINARY_API_KEY,
      apiSecret: env.CLOUDINARY_API_SECRET,
      folder: env.CLOUDINARY_FOLDER,
    });
  } else {
    storageInstance = new LocalStorageAdapter(env.UPLOAD_DIR);
  }

  return storageInstance;
}
