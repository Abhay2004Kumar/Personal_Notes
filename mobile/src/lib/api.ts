import AsyncStorage from '@react-native-async-storage/async-storage';
import { File as ExpoFile, UploadType } from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import type {
  BlockItem,
  PageItem,
  PageShareSettings,
  SharedPageDetailResponse,
  SharedPageSummary,
  ShareMode,
  UploadedImageResponse,
  UserProfile,
} from '@/types/notion';

export const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL?.replace(/\/+$/, '') || 'http://10.0.2.2:4000';

export const WEB_APP_URL =
  process.env.EXPO_PUBLIC_WEB_URL?.replace(/\/+$/, '') || '';

export function buildShareLink(token: string): string {
  if (WEB_APP_URL) {
    return `${WEB_APP_URL}/share/${token}`;
  }
  return `personalnotion://share/${token}`;
}

export function extractShareToken(input: string): string {
  const trimmed = input.trim();
  const sharePathMatch = trimmed.match(/\/share\/([A-Za-z0-9_-]+)/);
  if (sharePathMatch?.[1]) {
    return sharePathMatch[1];
  }
  return trimmed;
}

const TOKEN_STORAGE_KEY = 'pn_auth_token';

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function getStoredToken(): Promise<string | null> {
  try {
    const secureVal = await SecureStore.getItemAsync(TOKEN_STORAGE_KEY);
    if (secureVal) return secureVal;
  } catch {
    // Fallback to AsyncStorage if SecureStore is unavailable on a device/runtime
  }
  return AsyncStorage.getItem(TOKEN_STORAGE_KEY);
}

export async function setStoredToken(token: string | null): Promise<void> {
  try {
    if (token) {
      await SecureStore.setItemAsync(TOKEN_STORAGE_KEY, token);
    } else {
      await SecureStore.deleteItemAsync(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore SecureStore failures and mirror to AsyncStorage
  }

  if (token) {
    await AsyncStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    await AsyncStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

export function resolveMediaUrl(url?: string | null): string {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:')) {
    return url;
  }
  return `${API_BASE_URL}${url.startsWith('/') ? '' : '/'}${url}`;
}

export interface LocalImageAsset {
  uri: string;
  fileName?: string | null;
  mimeType?: string | null;
}

async function requestJson<T>(
  path: string,
  options: RequestInit & { token?: string | null } = {}
): Promise<T> {
  const { token, headers, ...rest } = options;
  const authToken = token !== undefined ? token : await getStoredToken();

  const mergedHeaders = new Headers(headers);
  const isFormData = rest.body instanceof FormData;
  if (!isFormData && !mergedHeaders.has('Content-Type')) {
    mergedHeaders.set('Content-Type', 'application/json');
  }
  if (authToken) {
    mergedHeaders.set('Authorization', `Bearer ${authToken}`);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...rest,
    headers: mergedHeaders,
  });

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const errCode = payload?.error?.code || 'REQUEST_FAILED';
    const errMsg = payload?.error?.message || `Request failed (${response.status})`;
    throw new ApiError(response.status, errCode, errMsg);
  }

  return payload as T;
}

export const api = {
  auth: {
    register(input: { email: string; password: string; name?: string }) {
      return requestJson<{ token: string; user: UserProfile }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(input),
        token: null,
      });
    },
    login(input: { email: string; password: string }) {
      return requestJson<{ token: string; user: UserProfile }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(input),
        token: null,
      });
    },
    me(token?: string | null) {
      return requestJson<{ user: UserProfile }>('/api/auth/me', {
        method: 'GET',
        token,
      });
    },
  },

  pages: {
    list(params?: { includeArchived?: boolean; search?: string }) {
      const qs = new URLSearchParams();
      if (params?.includeArchived) qs.set('includeArchived', 'true');
      if (params?.search) qs.set('search', params.search);
      const query = qs.toString();
      return requestJson<{ pages: PageItem[] }>(
        `/api/pages${query ? `?${query}` : ''}`
      );
    },
    create(input: {
      title?: string;
      icon?: string | null;
      coverUrl?: string | null;
      parentPageId?: string | null;
    }) {
      return requestJson<{ page: PageItem; blocks: BlockItem[] }>('/api/pages', {
        method: 'POST',
        body: JSON.stringify(input),
      });
    },
    update(
      id: string,
      input: Partial<Pick<PageItem, 'title' | 'icon' | 'coverUrl' | 'parentPageId' | 'isArchived'>>
    ) {
      return requestJson<{ page: PageItem }>(`/api/pages/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(input),
      });
    },
    delete(id: string, permanent = false) {
      return requestJson<{
        deleted: boolean;
        page?: PageItem;
        deletedPageIds?: string[];
        archivedPageIds?: string[];
        deletedAssets?: string[];
      }>(`/api/pages/${id}${permanent ? '?permanent=true' : ''}`, {
        method: 'DELETE',
      });
    },
    getBlocks(pageId: string) {
      return requestJson<{ page: PageItem; blocks: BlockItem[] }>(
        `/api/pages/${pageId}/blocks`
      );
    },
    getShare(pageId: string) {
      return requestJson<PageShareSettings>(`/api/pages/${pageId}/share`);
    },
    updateShare(
      pageId: string,
      input: {
        shareMode?: ShareMode;
        addRecipient?: string;
        removeUserId?: string;
        regenerateToken?: boolean;
      }
    ) {
      return requestJson<PageShareSettings>(`/api/pages/${pageId}/share`, {
        method: 'PATCH',
        body: JSON.stringify(input),
      });
    },
  },

  shared: {
    listWithMe() {
      return requestJson<{ pages: SharedPageSummary[] }>('/api/shared-with-me');
    },
    getPageBlocks(pageId: string) {
      return requestJson<SharedPageDetailResponse>(
        `/api/shared-pages/${pageId}/blocks`
      );
    },
    getByToken(token: string) {
      return requestJson<SharedPageDetailResponse>(
        `/api/share/${encodeURIComponent(token)}`
      );
    },
  },

  blocks: {
    batch(input: {
      pageId: string;
      upserts: Array<{
        _id: string;
        parentId: string | null;
        type: BlockItem['type'];
        properties: BlockItem['properties'];
        children: string[];
        order: number;
      }>;
      deletes: string[];
    }) {
      return requestJson<{
        blocks: BlockItem[];
        deletedAssets?: string[];
        syncedAt: string;
      }>('/api/blocks/batch', {
        method: 'POST',
        body: JSON.stringify(input),
      });
    },
    delete(id: string) {
      return requestJson<{ deletedIds: string[]; deletedAssets?: string[] }>(
        `/api/blocks/${id}`,
        { method: 'DELETE' }
      );
    },
  },

  uploads: {
    async image(asset: LocalImageAsset): Promise<UploadedImageResponse> {
      const extension = asset.uri.split('.').pop()?.toLowerCase() || 'jpg';
      const fallbackName = `photo-${Date.now()}.${extension}`;
      const mimeType =
        asset.mimeType ||
        (extension === 'png'
          ? 'image/png'
          : extension === 'webp'
            ? 'image/webp'
            : extension === 'gif'
              ? 'image/gif'
              : 'image/jpeg');

      if (Platform.OS === 'web') {
        const blobRes = await fetch(asset.uri);
        const blob = await blobRes.blob();
        const formData = new FormData();
        formData.append('file', blob, asset.fileName || fallbackName);
        return requestJson<UploadedImageResponse>('/api/uploads/image', {
          method: 'POST',
          body: formData,
        });
      }

      const authToken = await getStoredToken();
      const file = new ExpoFile(asset.uri);
      const result = await file.upload(`${API_BASE_URL}/api/uploads/image`, {
        httpMethod: 'POST',
        uploadType: UploadType.MULTIPART,
        fieldName: 'file',
        mimeType,
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : undefined,
      });

      let payload: Record<string, any> | null = null;
      try {
        payload = JSON.parse(result.body) as Record<string, any>;
      } catch {
        payload = null;
      }

      if (result.status < 200 || result.status >= 300) {
        const errCode = payload?.error?.code || 'UPLOAD_FAILED';
        const errMsg =
          payload?.error?.message || `Image upload failed (${result.status})`;
        throw new ApiError(result.status, errCode, errMsg);
      }

      return payload as UploadedImageResponse;
    },
  },
};
