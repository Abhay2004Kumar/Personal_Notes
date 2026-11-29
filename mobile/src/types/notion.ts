export const BLOCK_TYPES = [
  'page',
  'paragraph',
  'h1',
  'h2',
  'h3',
  'bulleted_list',
  'numbered_list',
  'to_do',
  'code',
  'quote',
  'divider',
  'image',
] as const;

export type BlockType = (typeof BLOCK_TYPES)[number];

export type ShareMode = 'private' | 'restricted' | 'public';

export interface UserProfile {
  _id: string;
  email: string;
  name: string;
  createdAt?: string;
}

export interface ShareRecipient {
  _id: string;
  email: string;
  name: string;
}

export interface PageShareSettings {
  shareMode: ShareMode;
  shareToken: string | null;
  sharedWith: ShareRecipient[];
}

export interface PageItem {
  _id: string;
  userId: string;
  title: string;
  icon: string | null;
  coverUrl: string | null;
  parentPageId: string | null;
  isArchived: boolean;
  shareMode?: ShareMode;
  shareToken?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SharedPageSummary {
  _id: string;
  title: string;
  icon: string | null;
  coverUrl: string | null;
  shareMode: ShareMode;
  shareToken: string | null;
  updatedAt: string;
  createdAt: string;
  owner: ShareRecipient | null;
}

export interface SharedPageDetailResponse {
  page: Omit<PageItem, 'userId' | 'parentPageId' | 'isArchived'>;
  blocks: BlockItem[];
  owner: ShareRecipient | null;
  permission: 'owner' | 'view';
}

export interface BlockProperties {
  text?: string;
  checked?: boolean;
  language?: string;
  url?: string;
  publicId?: string;
  alt?: string;
  caption?: string;
  width?: number;
  targetPageId?: string;
}

export interface BlockItem {
  _id: string;
  userId?: string;
  pageId: string;
  parentId: string | null;
  type: BlockType;
  properties: BlockProperties;
  children: string[];
  order: number;
  createdAt?: string;
  updatedAt?: string;
}

export type SyncStatus = 'idle' | 'saving' | 'saved' | 'error';

export interface UploadedImageResponse {
  url: string;
  filename: string;
  publicId?: string;
  mimeType: string;
  size: number;
  storageProvider: 'local' | 'cloudinary';
}
