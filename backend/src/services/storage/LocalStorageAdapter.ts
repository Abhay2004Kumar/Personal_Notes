import { randomUUID } from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { StorageAdapter, StoredImageResult, UploadedImageInput } from './StorageAdapter';

const MIME_EXTENSION_MAP: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

export class LocalStorageAdapter implements StorageAdapter {
  public readonly providerName = 'local' as const;
  private readonly uploadDir: string;

  constructor(uploadDir: string) {
    this.uploadDir = uploadDir;
  }

  private async ensureUploadDir(): Promise<void> {
    await fs.mkdir(this.uploadDir, { recursive: true });
  }

  private resolveExtension(file: UploadedImageInput): string {
    const mapped = MIME_EXTENSION_MAP[file.mimeType.toLowerCase()];
    if (mapped) return mapped;

    const ext = path.extname(file.originalName).toLowerCase();
    if (ext && ['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(ext)) {
      return ext === '.jpeg' ? '.jpg' : ext;
    }

    return '.bin';
  }

  async saveImage(file: UploadedImageInput): Promise<StoredImageResult> {
    await this.ensureUploadDir();
    const ext = this.resolveExtension(file);
    const filename = `${Date.now()}-${randomUUID()}${ext}`;
    const destinationPath = path.join(this.uploadDir, filename);

    await fs.writeFile(destinationPath, file.buffer);

    return {
      url: `/uploads/${filename}`,
      filename,
      mimeType: file.mimeType,
      size: file.size,
      storageProvider: this.providerName,
    };
  }

  async deleteImage(filenameOrKey: string): Promise<void> {
    const safeName = path.basename(filenameOrKey);
    const targetPath = path.join(this.uploadDir, safeName);
    try {
      await fs.unlink(targetPath);
    } catch (err) {
      const nodeErr = err as NodeJS.ErrnoException;
      if (nodeErr.code !== 'ENOENT') {
        throw err;
      }
    }
  }

  async deleteImageByUrl(url: string): Promise<boolean> {
    if (!url.startsWith('/uploads/') && !url.includes('/uploads/')) {
      return false;
    }
    const cleanUrl = url.split('?')[0];
    const filename = path.basename(cleanUrl);
    if (!filename) return false;
    await this.deleteImage(filename);
    return true;
  }
}
