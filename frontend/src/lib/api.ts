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
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, '') || 'http://localhost:4000';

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

export function getStoredToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string | null): void {
  if (typeof window === 'undefined') return;
  if (token) {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

export function resolveMediaUrl(url?: string | null): string {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:')) {
    return url;
  }
  return `${API_BASE_URL}${url.startsWith('/') ? '' : '/'}${url}`;
}

async function requestJson<T>(
  path: string,
  options: RequestInit & { token?: string | null } = {}
): Promise<T> {
  const { token, headers, ...rest } = options;
  const authToken = token !== undefined ? token : getStoredToken();

  const mergedHeaders = new Headers(headers);
  if (!(rest.body instanceof FormData) && !mergedHeaders.has('Content-Type')) {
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
      return requestJson<{ blocks: BlockItem[]; syncedAt: string }>(
        '/api/blocks/batch',
        {
          method: 'POST',
          body: JSON.stringify(input),
        }
      );
    },
    update(
      id: string,
      input: Partial<Pick<BlockItem, 'parentId' | 'type' | 'properties' | 'children' | 'order'>>
    ) {
      return requestJson<{ block: BlockItem }>(`/api/blocks/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(input),
      });
    },
    delete(id: string) {
      return requestJson<{ deletedIds: string[] }>(`/api/blocks/${id}`, {
        method: 'DELETE',
      });
    },
  },

  uploads: {
    image(file: File) {
      const formData = new FormData();
      formData.append('file', file);
      return requestJson<UploadedImageResponse>('/api/uploads/image', {
        method: 'POST',
        body: formData,
      });
    },
  },
};
