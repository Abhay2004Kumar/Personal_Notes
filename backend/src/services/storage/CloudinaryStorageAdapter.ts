import { v2 as cloudinary } from 'cloudinary';
import { AppError } from '../../middleware/errorHandler';
import { StorageAdapter, StoredImageResult, UploadedImageInput } from './StorageAdapter';

export interface CloudinaryStorageOptions {
  cloudinaryUrl?: string;
  cloudName?: string;
  apiKey?: string;
  apiSecret?: string;
  folder: string;
}

function parseCloudinaryCredentials(options: CloudinaryStorageOptions): {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
} | null {
  if (options.cloudinaryUrl) {
    try {
      const parsed = new URL(options.cloudinaryUrl);
      if (parsed.protocol === 'cloudinary:' && parsed.hostname && parsed.username && parsed.password) {
        return {
          cloudName: parsed.hostname,
          apiKey: decodeURIComponent(parsed.username),
          apiSecret: decodeURIComponent(parsed.password),
        };
      }
    } catch {
      return null;
    }
  }

  if (options.cloudName && options.apiKey && options.apiSecret) {
    return {
      cloudName: options.cloudName,
      apiKey: options.apiKey,
      apiSecret: options.apiSecret,
    };
  }

  return null;
}

/**
 * Extracts the Cloudinary `public_id` from a standard Cloudinary delivery URL:
 * https://res.cloudinary.com/<cloud>/image/upload/v12345/folder/name.png -> folder/name
 */
export function extractCloudinaryPublicId(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (!parsed.hostname.endsWith('cloudinary.com')) {
      return null;
    }
    const uploadMarker = '/upload/';
    const idx = parsed.pathname.indexOf(uploadMarker);
    if (idx === -1) return null;

    let remainder = parsed.pathname.slice(idx + uploadMarker.length);
    // Strip optional version segment like "v1795869259/"
    remainder = remainder.replace(/^v\d+\//, '');
    // Strip trailing file extension
    const withoutExt = remainder.replace(/\.[^/.]+$/, '');
    return withoutExt ? decodeURIComponent(withoutExt) : null;
  } catch {
    return null;
  }
}

export class CloudinaryStorageAdapter implements StorageAdapter {
  public readonly providerName = 'cloudinary' as const;
  private readonly folder: string;
  private readonly configured: boolean;

  constructor(options: CloudinaryStorageOptions) {
    this.folder = options.folder;
    const creds = parseCloudinaryCredentials(options);
    this.configured = Boolean(creds);

    if (creds) {
      cloudinary.config({
        cloud_name: creds.cloudName,
        api_key: creds.apiKey,
        api_secret: creds.apiSecret,
        secure: true,
      });
    }
  }

  private assertConfigured(): void {
    if (!this.configured) {
      throw new AppError(
        500,
        'CLOUDINARY_NOT_CONFIGURED',
        'Cloudinary storage requires CLOUDINARY_URL (or CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET) in .env'
      );
    }
  }

  async saveImage(file: UploadedImageInput): Promise<StoredImageResult> {
    this.assertConfigured();

    return new Promise<StoredImageResult>((resolve, reject) => {
      const uploadStream = cloudinary.uploader.upload_stream(
        {
          folder: this.folder,
          resource_type: 'image',
          use_filename: true,
          unique_filename: true,
        },
        (error, result) => {
          if (error || !result) {
            const rawMessage = error?.message || 'Cloudinary upload failed';
            const isForbidden =
              error?.http_code === 403 || rawMessage.includes('403');
            const message = isForbidden
              ? 'Cloudinary returned 403 Forbidden: verify the API key in CLOUDINARY_URL has upload/create permissions enabled in Cloudinary Console, or set STORAGE_PROVIDER=local in backend/.env.'
              : rawMessage;
            reject(new AppError(502, 'CLOUDINARY_UPLOAD_FAILED', message));
            return;
          }

          resolve({
            url: result.secure_url,
            filename: result.original_filename || file.originalName,
            publicId: result.public_id,
            mimeType: file.mimeType,
            size: result.bytes ?? file.size,
            storageProvider: this.providerName,
          });
        }
      );

      uploadStream.end(file.buffer);
    });
  }

  async deleteImage(filenameOrPublicId: string): Promise<void> {
    this.assertConfigured();
    await cloudinary.uploader.destroy(filenameOrPublicId, {
      resource_type: 'image',
      invalidate: true,
    });
  }

  async deleteImageByUrl(url: string, publicId?: string): Promise<boolean> {
    const resolvedId = publicId || extractCloudinaryPublicId(url);
    if (!resolvedId) {
      return false;
    }
    await this.deleteImage(resolvedId);
    return true;
  }
}
