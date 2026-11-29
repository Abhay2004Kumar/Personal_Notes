'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Eye, FilePlus2, ListTree, Loader2, PanelLeftOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { BlockEditor } from '@/components/editor/BlockEditor';
import type { UploadedImagePayload } from '@/components/editor/ImageBlock';
import { ReadOnlyNoteView } from '@/components/editor/ReadOnlyNoteView';
import { PageHeader } from '@/components/workspace/PageHeader';
import { ShareDialog } from '@/components/workspace/ShareDialog';
import { Sidebar } from '@/components/workspace/Sidebar';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/api';
import { diffDirtyBlockIds, normalizeBlocks } from '@/lib/blockTree';
import type {
  BlockItem,
  PageItem,
  SharedPageDetailResponse,
  SharedPageSummary,
  SyncStatus,
} from '@/types/notion';

const BLOCK_SYNC_DEBOUNCE_MS = 500;
const PAGE_SYNC_DEBOUNCE_MS = 450;

export function WorkspaceShell() {
  const { user, logout } = useAuth();
  const [pages, setPages] = useState<PageItem[]>([]);
  const [sharedPages, setSharedPages] = useState<SharedPageSummary[]>([]);
  const [loadingPages, setLoadingPages] = useState(true);
  const [activePageId, setActivePageId] = useState<string | null>(null);
  const [activeSharedPageId, setActiveSharedPageId] = useState<string | null>(null);
  const [sharedDetail, setSharedDetail] = useState<SharedPageDetailResponse | null>(null);
  const [loadingSharedDetail, setLoadingSharedDetail] = useState(false);
  const [shareDialogOpen, setShareDialogOpen] = useState(false);
  const [blocks, setBlocks] = useState<BlockItem[]>([]);
  const [loadingBlocks, setLoadingBlocks] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [showOutline, setShowOutline] = useState(true);

  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);

  // Refs for debounced optimistic sync without stale closures
  const activePageIdRef = useRef<string | null>(null);
  const blocksRef = useRef<BlockItem[]>([]);
  const dirtyBlockIdsRef = useRef<Set<string>>(new Set());
  const deletedBlockIdsRef = useRef<Set<string>>(new Set());
  const blockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const pendingPageUpdatesRef = useRef<
    Map<string, Partial<Pick<PageItem, 'title' | 'icon' | 'coverUrl' | 'isArchived'>>>
  >(new Map());
  const pageTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    activePageIdRef.current = activePageId;
  }, [activePageId]);

  const activePages = useMemo(
    () => pages.filter((p) => !p.isArchived),
    [pages]
  );
  const archivedPages = useMemo(
    () => pages.filter((p) => p.isArchived),
    [pages]
  );
  const activePage = useMemo(
    () => pages.find((p) => p._id === activePageId) ?? null,
    [pages, activePageId]
  );

  const flushBlockSync = useCallback(async (targetPageId?: string | null) => {
    const pageId = targetPageId ?? activePageIdRef.current;
    if (!pageId) return;

    if (blockTimerRef.current) {
      clearTimeout(blockTimerRef.current);
      blockTimerRef.current = null;
    }

    const dirtyIds = Array.from(dirtyBlockIdsRef.current);
    const deleteIds = Array.from(deletedBlockIdsRef.current);

    if (dirtyIds.length === 0 && deleteIds.length === 0) {
      return;
    }

    const currentBlocksMap = new Map(blocksRef.current.map((b) => [b._id, b]));
    const upserts = dirtyIds
      .map((id) => currentBlocksMap.get(id))
      .filter((b): b is BlockItem => Boolean(b && b.pageId === pageId))
      .map((b) => ({
        _id: b._id,
        parentId: b.parentId ?? null,
        type: b.type,
        properties: b.properties,
        children: b.children,
        order: b.order,
      }));

    if (upserts.length === 0 && deleteIds.length === 0) {
      dirtyBlockIdsRef.current.clear();
      deletedBlockIdsRef.current.clear();
      return;
    }

    // Clear snapshotted IDs optimistically before sending; restore on error
    for (const id of dirtyIds) dirtyBlockIdsRef.current.delete(id);
    for (const id of deleteIds) deletedBlockIdsRef.current.delete(id);

    setSyncStatus('saving');
    setSyncError(null);

    try {
      const res = await api.blocks.batch({
        pageId,
        upserts,
        deletes: deleteIds,
      });

      setLastSavedAt(res.syncedAt);
      if (dirtyBlockIdsRef.current.size === 0 && deletedBlockIdsRef.current.size === 0) {
        setSyncStatus('saved');
      }
    } catch (err) {
      for (const id of dirtyIds) dirtyBlockIdsRef.current.add(id);
      for (const id of deleteIds) deletedBlockIdsRef.current.add(id);
      setSyncStatus('error');
      setSyncError(err instanceof Error ? err.message : 'Failed to save blocks');
    }
  }, []);

  const flushPageMetaSync = useCallback(async () => {
    if (pageTimerRef.current) {
      clearTimeout(pageTimerRef.current);
      pageTimerRef.current = null;
    }

    const entries = Array.from(pendingPageUpdatesRef.current.entries());
    if (entries.length === 0) return;

    pendingPageUpdatesRef.current.clear();
    setSyncStatus('saving');
    setSyncError(null);

    try {
      await Promise.all(
        entries.map(async ([pageId, patch]) => {
          const { page: updated } = await api.pages.update(pageId, patch);
          setPages((prev) => prev.map((p) => (p._id === updated._id ? updated : p)));
        })
      );
      setLastSavedAt(new Date().toISOString());
      if (dirtyBlockIdsRef.current.size === 0 && deletedBlockIdsRef.current.size === 0) {
        setSyncStatus('saved');
      }
    } catch (err) {
      for (const [id, patch] of entries) {
        const existing = pendingPageUpdatesRef.current.get(id) ?? {};
        pendingPageUpdatesRef.current.set(id, { ...patch, ...existing });
      }
      setSyncStatus('error');
      setSyncError(err instanceof Error ? err.message : 'Failed to save page details');
    }
  }, []);

  const loadPages = useCallback(async () => {
    if (!user) return;
    setLoadingPages(true);
    try {
      const [{ pages: fetched }, sharedRes] = await Promise.all([
        api.pages.list({ includeArchived: true }),
        api.shared.listWithMe().catch(() => ({ pages: [] })),
      ]);
      setPages(fetched);
      setSharedPages(sharedRes.pages);

      const urlPageId =
        typeof window !== 'undefined'
          ? new URLSearchParams(window.location.search).get('page')
          : null;
      const savedPageId =
        typeof window !== 'undefined'
          ? window.localStorage.getItem(`pn_last_page_${user._id}`)
          : null;

      const candidateId = urlPageId || savedPageId;
      const candidateExists = candidateId && fetched.some((p) => p._id === candidateId);

      if (candidateExists && candidateId) {
        setActivePageId(candidateId);
      } else {
        const firstActive = fetched.find((p) => !p.isArchived) ?? fetched[0] ?? null;
        setActivePageId(firstActive ? firstActive._id : null);
      }
    } finally {
      setLoadingPages(false);
    }
  }, [user]);

  useEffect(() => {
    void loadPages();
  }, [loadPages]);

  const loadBlocksForPage = useCallback(async (pageId: string) => {
    setLoadingBlocks(true);
    try {
      const { page, blocks: fetchedBlocks } = await api.pages.getBlocks(pageId);
      const normalized = normalizeBlocks(fetchedBlocks);
      blocksRef.current = normalized;
      dirtyBlockIdsRef.current.clear();
      deletedBlockIdsRef.current.clear();
      setBlocks(normalized);
      setPages((prev) => prev.map((p) => (p._id === page._id ? page : p)));
      setSyncStatus('saved');
      setSyncError(null);
    } catch (err) {
      setSyncStatus('error');
      setSyncError(err instanceof Error ? err.message : 'Failed to load page blocks');
    } finally {
      setLoadingBlocks(false);
    }
  }, []);

  useEffect(() => {
    if (!activePageId || !user) return;

    if (typeof window !== 'undefined') {
      window.localStorage.setItem(`pn_last_page_${user._id}`, activePageId);
      const url = new URL(window.location.href);
      url.searchParams.set('page', activePageId);
      window.history.replaceState({}, '', url.toString());
    }

    void loadBlocksForPage(activePageId);
  }, [activePageId, loadBlocksForPage, user]);

  // Warn before closing tab if unsaved changes are still queued
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (
        dirtyBlockIdsRef.current.size > 0 ||
        deletedBlockIdsRef.current.size > 0 ||
        pendingPageUpdatesRef.current.size > 0
      ) {
        e.preventDefault();
        e.returnValue = '';
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  const handleSelectPage = useCallback(
    async (nextPageId: string) => {
      setActiveSharedPageId(null);
      setSharedDetail(null);
      if (nextPageId === activePageIdRef.current) return;
      await Promise.all([
        flushBlockSync(activePageIdRef.current),
        flushPageMetaSync(),
      ]);
      setActivePageId(nextPageId);
    },
    [flushBlockSync, flushPageMetaSync]
  );

  const handleSelectSharedPage = useCallback(
    async (sharedPageId: string) => {
      await Promise.all([
        flushBlockSync(activePageIdRef.current),
        flushPageMetaSync(),
      ]);
      setActivePageId(null);
      setActiveSharedPageId(sharedPageId);
      setLoadingSharedDetail(true);
      try {
        const detail = await api.shared.getPageBlocks(sharedPageId);
        setSharedDetail(detail);
      } catch {
        setSharedDetail(null);
      } finally {
        setLoadingSharedDetail(false);
      }
    },
    [flushBlockSync, flushPageMetaSync]
  );

  const handleCreatePage = useCallback(
    async (parentPageId: string | null = null): Promise<PageItem> => {
      await Promise.all([
        flushBlockSync(activePageIdRef.current),
        flushPageMetaSync(),
      ]);

      const { page: created, blocks: initialBlocks } = await api.pages.create({
        title: 'Untitled',
        icon: '📄',
        parentPageId,
      });

      setPages((prev) => [created, ...prev]);
      blocksRef.current = initialBlocks;
      dirtyBlockIdsRef.current.clear();
      deletedBlockIdsRef.current.clear();
      setBlocks(initialBlocks);
      setActivePageId(created._id);
      setSyncStatus('saved');
      return created;
    },
    [flushBlockSync, flushPageMetaSync]
  );

  const handleUpdateActivePage = useCallback(
    (updates: Partial<Pick<PageItem, 'title' | 'icon' | 'coverUrl' | 'isArchived'>>) => {
      if (!activePageIdRef.current) return;
      const pageId = activePageIdRef.current;

      setPages((prev) =>
        prev.map((p) => (p._id === pageId ? { ...p, ...updates } : p))
      );

      const prevPatch = pendingPageUpdatesRef.current.get(pageId) ?? {};
      pendingPageUpdatesRef.current.set(pageId, { ...prevPatch, ...updates });
      setSyncStatus('saving');

      const immediate =
        updates.icon !== undefined ||
        updates.coverUrl !== undefined ||
        updates.isArchived !== undefined;

      if (immediate) {
        void flushPageMetaSync();
        return;
      }

      if (pageTimerRef.current) clearTimeout(pageTimerRef.current);
      pageTimerRef.current = setTimeout(() => {
        void flushPageMetaSync();
      }, PAGE_SYNC_DEBOUNCE_MS);
    },
    [flushPageMetaSync]
  );

  const handleArchivePage = useCallback(
    async (pageId: string) => {
      const res = await api.pages.delete(pageId, false);
      const archivedSet = new Set(res.archivedPageIds ?? [pageId]);

      setPages((prev) => {
        const next = prev.map((p) =>
          archivedSet.has(p._id) ? { ...p, isArchived: true } : p
        );
        if (activePageIdRef.current && archivedSet.has(activePageIdRef.current)) {
          const fallback = next.find((p) => !p.isArchived) ?? null;
          setActivePageId(fallback ? fallback._id : null);
        }
        return next;
      });
    },
    []
  );

  const handleRestorePage = useCallback(async (pageId: string) => {
    const { page: restored } = await api.pages.update(pageId, {
      isArchived: false,
    });
    setPages((prev) => prev.map((p) => (p._id === restored._id ? restored : p)));
    setActivePageId(restored._id);
  }, []);

  const handlePermanentDeletePage = useCallback(async (pageId: string) => {
    const res = await api.pages.delete(pageId, true);
    const deletedSet = new Set(res.deletedPageIds ?? [pageId]);

    setPages((prev) => {
      const remaining = prev.filter((p) => !deletedSet.has(p._id));
      if (activePageIdRef.current && deletedSet.has(activePageIdRef.current)) {
        const fallback = remaining.find((p) => !p.isArchived) ?? remaining[0] ?? null;
        setActivePageId(fallback ? fallback._id : null);
      }
      return remaining;
    });
  }, []);

  const handleBlocksChange = useCallback(
    (
      nextBlocks: BlockItem[],
      options?: { immediate?: boolean; deletedIds?: string[] }
    ) => {
      const changedIds = diffDirtyBlockIds(blocksRef.current, nextBlocks);
      for (const id of changedIds) {
        dirtyBlockIdsRef.current.add(id);
        deletedBlockIdsRef.current.delete(id);
      }
      if (options?.deletedIds) {
        for (const delId of options.deletedIds) {
          dirtyBlockIdsRef.current.delete(delId);
          deletedBlockIdsRef.current.add(delId);
        }
      }

      blocksRef.current = nextBlocks;
      setBlocks(nextBlocks);
      setSyncStatus('saving');

      if (options?.immediate) {
        void flushBlockSync(activePageIdRef.current);
        return;
      }

      if (blockTimerRef.current) {
        clearTimeout(blockTimerRef.current);
      }
      blockTimerRef.current = setTimeout(() => {
        void flushBlockSync(activePageIdRef.current);
      }, BLOCK_SYNC_DEBOUNCE_MS);
    },
    [flushBlockSync]
  );

  const handleUploadImage = useCallback(
    async (file: File): Promise<UploadedImagePayload> => {
      setSyncStatus('saving');
      try {
        const result = await api.uploads.image(file);
        setSyncStatus('saved');
        setLastSavedAt(new Date().toISOString());
        return { url: result.url, publicId: result.publicId };
      } catch (err) {
        setSyncStatus('error');
        setSyncError(err instanceof Error ? err.message : 'Image upload failed');
        throw err;
      }
    },
    []
  );

  const handleUploadCoverImage = useCallback(
    async (file: File) => {
      const { url } = await handleUploadImage(file);
      handleUpdateActivePage({ coverUrl: url });
    },
    [handleUpdateActivePage, handleUploadImage]
  );

  const handleCreateEmbeddedSubpage = useCallback(async (): Promise<PageItem> => {
    const parentId = activePageIdRef.current;
    const { page: created } = await api.pages.create({
      title: 'Untitled Sub-page',
      icon: '📄',
      parentPageId: parentId,
    });
    setPages((prev) => [created, ...prev]);
    return created;
  }, []);

  if (!user) return null;

  return (
    <div className="flex h-screen w-full overflow-hidden bg-background">
      <Sidebar
        user={user}
        pages={activePages}
        sharedPages={sharedPages}
        archivedPages={archivedPages}
        activePageId={activePageId}
        activeSharedPageId={activeSharedPageId}
        loading={loadingPages}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        onSelectPage={(id) => void handleSelectPage(id)}
        onSelectSharedPage={(id) => void handleSelectSharedPage(id)}
        onCreatePage={async (parentId) => {
          setActiveSharedPageId(null);
          setSharedDetail(null);
          await handleCreatePage(parentId ?? null);
        }}
        onArchivePage={handleArchivePage}
        onRestorePage={handleRestorePage}
        onPermanentDeletePage={handlePermanentDeletePage}
        onLogout={logout}
      />

      <main className="flex min-w-0 flex-1 flex-col overflow-y-auto bg-background">
        {loadingPages ? (
          <div className="mx-auto w-full max-w-3xl space-y-4 px-8 py-16">
            <Skeleton className="h-10 w-64" />
            <Skeleton className="h-5 w-full" />
            <Skeleton className="h-5 w-4/5" />
            <Skeleton className="h-5 w-3/5" />
          </div>
        ) : activeSharedPageId ? (
          <>
            <header className="sticky top-0 z-20 flex h-12 items-center justify-between border-b bg-background/90 px-4 backdrop-blur-sm">
              <div className="flex items-center gap-2">
                {sidebarCollapsed && (
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setSidebarCollapsed(false)}
                    className="h-8 w-8"
                    aria-label="Expand sidebar"
                  >
                    <PanelLeftOpen className="h-4 w-4" />
                  </Button>
                )}
                <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-2.5 py-0.5 text-xs text-muted-foreground">
                  <Eye className="h-3.5 w-3.5" />
                  View only
                </span>
              </div>

              <Button
                variant={showOutline ? 'secondary' : 'ghost'}
                size="icon"
                onClick={() => setShowOutline((v) => !v)}
                className="hidden h-8 w-8 xl:inline-flex"
                aria-label="Toggle heading outline"
              >
                <ListTree className="h-4 w-4" />
              </Button>
            </header>

            {loadingSharedDetail || !sharedDetail ? (
              <div className="mx-auto flex w-full max-w-6xl items-center gap-2 px-6 py-8 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading shared note...
              </div>
            ) : (
              <ReadOnlyNoteView
                page={sharedDetail.page}
                blocks={sharedDetail.blocks}
                owner={sharedDetail.owner}
                showOutline={showOutline}
              />
            )}
          </>
        ) : !activePage ? (
          <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
            <h2 className="text-xl font-semibold">No active pages</h2>
            <p className="mt-1 max-w-sm text-sm text-muted-foreground">
              Create your first page or restore one from Trash to start writing.
            </p>
            <Button onClick={() => void handleCreatePage(null)} className="mt-4">
              <FilePlus2 className="h-4 w-4" />
              Create New Page
            </Button>
          </div>
        ) : (
          <>
            <PageHeader
              page={activePage}
              allPages={pages}
              sidebarCollapsed={sidebarCollapsed}
              showOutline={showOutline}
              syncStatus={syncStatus}
              syncError={syncError}
              lastSavedAt={lastSavedAt}
              onExpandSidebar={() => setSidebarCollapsed(false)}
              onToggleOutline={() => setShowOutline((v) => !v)}
              onOpenShare={() => setShareDialogOpen(true)}
              onSelectPage={(id) => void handleSelectPage(id)}
              onUpdatePage={handleUpdateActivePage}
              onCreateSubpage={async () => {
                await handleCreatePage(activePage._id);
              }}
              onArchivePage={() => handleArchivePage(activePage._id)}
              onRestorePage={() => handleRestorePage(activePage._id)}
              onRetrySync={() => {
                void flushPageMetaSync();
                void flushBlockSync(activePage._id);
              }}
              onUploadCoverImage={handleUploadCoverImage}
            />

            {loadingBlocks ? (
              <div className="mx-auto flex w-full max-w-6xl items-center gap-2 px-6 py-6 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading blocks from MongoDB...
              </div>
            ) : (
              <BlockEditor
                pageId={activePage._id}
                blocks={blocks}
                allPages={pages}
                showOutline={showOutline}
                onBlocksChange={handleBlocksChange}
                onUploadImage={handleUploadImage}
                onCreateEmbeddedSubpage={handleCreateEmbeddedSubpage}
                onSelectPage={(id) => void handleSelectPage(id)}
              />
            )}

            <ShareDialog
              open={shareDialogOpen}
              onOpenChange={setShareDialogOpen}
              pageId={activePage._id}
              pageTitle={activePage.title}
              currentUser={user}
            />
          </>
        )}
      </main>
    </div>
  );
}
