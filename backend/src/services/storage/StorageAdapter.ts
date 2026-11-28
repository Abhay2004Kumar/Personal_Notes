export interface UploadedImageInput {
  buffer: Buffer;
  originalName: string;
  mimeType: string;
  size: number;
}

export interface StoredImageResult {
  url: string;
  filename: string;
  publicId?: string;
  mimeType: string;
  size: number;
  storageProvider: 'local' | 'cloudinary';
}

/**
 * Storage adapter contract so local disk storage and Cloudinary cloud storage
 * can be swapped via STORAGE_PROVIDER without changing upload controllers.
 */
export interface StorageAdapter {
  readonly providerName: 'local' | 'cloudinary';
  saveImage(file: UploadedImageInput): Promise<StoredImageResult>;
  deleteImage(filenameOrPublicId: string): Promise<void>;
  deleteImageByUrl(url: string, publicId?: string): Promise<boolean>;
}
