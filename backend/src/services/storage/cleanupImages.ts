import { Block } from '../../models/Block';
import { Page } from '../../models/Page';
import { getStorageAdapter } from './index';

export interface ImageAssetRef {
  url?: string;
  publicId?: string;
}

/**
 * Deletes stored image assets (Cloudinary or local) only when no remaining
 * Block or Page in MongoDB still references that URL.
 */
export async function cleanupOrphanedImages(
  candidates: ImageAssetRef[]
): Promise<string[]> {
  const uniqueByUrl = new Map<string, ImageAssetRef>();
  for (const item of candidates) {
    if (item.url && item.url.trim().length > 0 && !uniqueByUrl.has(item.url)) {
      uniqueByUrl.set(item.url, item);
    }
  }

  if (uniqueByUrl.size === 0) {
    return [];
  }

  const storage = getStorageAdapter();
  const deletedUrls: string[] = [];

  for (const [url, ref] of uniqueByUrl.entries()) {
    try {
      const stillReferencedInBlocks = await Block.exists({ 'properties.url': url });
      if (stillReferencedInBlocks) continue;

      const stillReferencedInPages = await Page.exists({ coverUrl: url });
      if (stillReferencedInPages) continue;

      const removed = await storage.deleteImageByUrl(url, ref.publicId);
      if (removed) {
        deletedUrls.push(url);
      }
    } catch (err) {
      console.warn(
        '[ImageCleanup] Failed to delete asset from storage:',
        url,
        err instanceof Error ? err.message : err
      );
    }
  }

  return deletedUrls;
}
