import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Check,
  Eye,
  FilePlus2,
  ImagePlus,
  Indent,
  ListTree,
  Menu,
  MoreHorizontal,
  Outdent,
  Plus,
  RotateCcw,
  Share2,
  Trash2,
  X,
} from 'lucide-react-native';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  TextInput,
  View,
  type ListRenderItemInfo,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { EditorToolbar } from '@/components/editor/EditorToolbar';
import { BlockRow, type BlockTextInputRef } from '@/components/editor/BlockRow';
import { HeadingOutlineModal } from '@/components/editor/HeadingOutlineModal';
import type { UploadedImagePayload } from '@/components/editor/ImageBlockCard';
import {
  ImageViewerModal,
  type GalleryImageItem,
} from '@/components/editor/ImageViewerModal';
import {
  ReadOnlyBlockList,
  type ReadOnlyBlockListHandle,
} from '@/components/editor/ReadOnlyBlockList';
import { SLASH_COMMANDS, SlashMenuModal } from '@/components/editor/SlashMenuModal';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { SharePageModal } from '@/components/workspace/SharePageModal';
import { SidebarDrawer } from '@/components/workspace/SidebarDrawer';
import { useAuth } from '@/context/AuthContext';
import { api, extractShareToken, resolveMediaUrl, type LocalImageAsset } from '@/lib/api';
import {
  createBlockItem,
  deleteBlockPromoteChildren,
  diffDirtyBlockIds,
  flattenBlocksWithDepth,
  generateBlockId,
  indentBlock,
  insertSiblingAfter,
  moveBlockByOffset,
  normalizeBlocks,
  outdentBlock,
  transformBlockType,
  type FlattenedBlockEntry,
} from '@/lib/blockTree';
import type {
  BlockItem,
  BlockProperties,
  BlockType,
  PageItem,
  SharedPageDetailResponse,
  SharedPageSummary,
  SyncStatus,
} from '@/types/notion';

const BLOCK_SYNC_DEBOUNCE_MS = 500;
const PAGE_SYNC_DEBOUNCE_MS = 450;

const PRESET_ICONS = [
  '📄', '📝', '🚀', '💡', '📚', '✅', '🧠', '🎯',
  '🗂️', '🛠️', '🧪', '🎨', '📌', '⚡', '🌱', '🔒',
];

interface EditablePageHeaderProps {
  page: PageItem;
  childPages: PageItem[];
  onRemoveCover: () => void;
  onOpenIconPicker: () => void;
  onTitleChange: (title: string) => void;
  onSelectPage: (pageId: string) => void;
}

const EditablePageHeader = memo(function EditablePageHeader({
  page,
  childPages,
  onRemoveCover,
  onOpenIconPicker,
  onTitleChange,
  onSelectPage,
}: EditablePageHeaderProps) {
  return (
    <View className="-mx-3">
      {page.coverUrl && (
        <View className="relative h-36 w-full border-b border-border bg-card">
          <Image
            source={{ uri: resolveMediaUrl(page.coverUrl) }}
            resizeMode="cover"
            className="h-full w-full"
          />
          <Pressable
            onPress={onRemoveCover}
            className="absolute right-3 top-3 rounded-md bg-black/70 px-2.5 py-1"
          >
            <Text className="text-xs text-white">Remove cover</Text>
          </Pressable>
        </View>
      )}

      <View className="px-4 pb-3 pt-6">
        <View className="flex-row items-start gap-3">
          <Pressable
            onPress={onOpenIconPicker}
            className="h-12 w-12 items-center justify-center rounded-lg bg-card"
          >
            <Text className="text-3xl">{page.icon || '📄'}</Text>
          </Pressable>

          <TextInput
            value={page.title}
            onChangeText={onTitleChange}
            placeholder="Untitled"
            placeholderTextColor="#5C5C5C"
            multiline
            scrollEnabled={false}
            className="flex-1 pt-1 text-3xl font-bold text-foreground"
          />
        </View>

        {childPages.length > 0 && (
          <View className="mt-3 flex-row flex-wrap gap-2">
            {childPages.map((child) => (
              <Pressable
                key={child._id}
                onPress={() => onSelectPage(child._id)}
                className="flex-row items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1.5 active:bg-accent"
              >
                <Text className="text-xs">{child.icon || '📄'}</Text>
                <Text
                  numberOfLines={1}
                  className="max-w-[150px] text-xs font-medium text-foreground"
                >
                  {child.title || 'Untitled'}
                </Text>
              </Pressable>
            ))}
          </View>
        )}
      </View>
    </View>
  );
});

export function MobileWorkspace() {
  const { user, logout } = useAuth();
  const [pages, setPages] = useState<PageItem[]>([]);
  const [sharedPages, setSharedPages] = useState<SharedPageSummary[]>([]);
  const [loadingPages, setLoadingPages] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activePageId, setActivePageId] = useState<string | null>(null);
  const [activeSharedPageId, setActiveSharedPageId] = useState<string | null>(null);
  const [sharedDetail, setSharedDetail] = useState<SharedPageDetailResponse | null>(null);
  const [loadingShared, setLoadingShared] = useState(false);
  const [sharedError, setSharedError] = useState<string | null>(null);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [blocks, setBlocks] = useState<BlockItem[]>([]);
  const [loadingBlocks, setLoadingBlocks] = useState(false);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [pageActionsOpen, setPageActionsOpen] = useState(false);
  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const [slashModalBlockId, setSlashModalBlockId] = useState<string | null>(null);
  const [slashInitialQuery, setSlashInitialQuery] = useState('');
  const [actionSheetBlockId, setActionSheetBlockId] = useState<string | null>(null);
  const [focusedBlockId, setFocusedBlockId] = useState<string | null>(null);
  const [imageViewerState, setImageViewerState] = useState<{
    blockId: string;
    aspectRatio: number | null;
  } | null>(null);

  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [syncError, setSyncError] = useState<string | null>(null);

  const editorFlatListRef = useRef<FlatList<FlattenedBlockEntry> | null>(null);
  const readOnlyListRef = useRef<ReadOnlyBlockListHandle | null>(null);
  const inputRefs = useRef<Map<string, BlockTextInputRef>>(new Map());
  const pendingFocusIdRef = useRef<string | null>(null);
  const flattenedBlocksRef = useRef<FlattenedBlockEntry[]>([]);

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

  const activePages = useMemo(() => pages.filter((p) => !p.isArchived), [pages]);
  const archivedPages = useMemo(() => pages.filter((p) => p.isArchived), [pages]);
  const activePage = useMemo(
    () => pages.find((p) => p._id === activePageId) ?? null,
    [pages, activePageId]
  );

  const childPages = useMemo(() => {
    if (!activePage) return [];
    return pages.filter((p) => p.parentPageId === activePage._id && !p.isArchived);
  }, [pages, activePage]);

  const pageById = useMemo(
    () => new Map(pages.map((p) => [p._id, p])),
    [pages]
  );

  const flattenedBlocks = useMemo(() => flattenBlocksWithDepth(blocks), [blocks]);
  flattenedBlocksRef.current = flattenedBlocks;

  const galleryImages = useMemo<GalleryImageItem[]>(() => {
    const items: GalleryImageItem[] = [];
    for (const { block } of flattenedBlocks) {
      if (block.type === 'image' && block.properties.url) {
        items.push({
          id: block._id,
          uri: resolveMediaUrl(block.properties.url),
          caption: block.properties.caption,
          alt: block.properties.alt,
          aspectRatio:
            imageViewerState?.blockId === block._id
              ? imageViewerState.aspectRatio
              : undefined,
        });
      }
    }
    return items;
  }, [flattenedBlocks, imageViewerState]);

  const initialViewerIndex = useMemo(() => {
    if (!imageViewerState) return 0;
    const idx = galleryImages.findIndex((img) => img.id === imageViewerState.blockId);
    return idx >= 0 ? idx : 0;
  }, [galleryImages, imageViewerState]);

  const registerInputRef = useCallback((blockId: string, ref: BlockTextInputRef | null) => {
    if (ref) {
      inputRefs.current.set(blockId, ref);
    } else {
      inputRefs.current.delete(blockId);
    }
  }, []);

  const focusBlock = useCallback((blockId: string) => {
    pendingFocusIdRef.current = blockId;
    setFocusedBlockId(blockId);
    setTimeout(() => {
      const input = inputRefs.current.get(blockId);
      if (input) {
        input.focus();
        pendingFocusIdRef.current = null;
      }
    }, 60);
  }, []);

  useEffect(() => {
    const id = pendingFocusIdRef.current;
    if (id) {
      const input = inputRefs.current.get(id);
      if (input) {
        input.focus();
        pendingFocusIdRef.current = null;
      }
    }
  }, [blocks]);

  const flushBlockSync = useCallback(async (targetPageId?: string | null) => {
    const pageId = targetPageId ?? activePageIdRef.current;
    if (!pageId) return;

    if (blockTimerRef.current) {
      clearTimeout(blockTimerRef.current);
      blockTimerRef.current = null;
    }

    const dirtyIds = Array.from(dirtyBlockIdsRef.current);
    const deleteIds = Array.from(deletedBlockIdsRef.current);
    if (dirtyIds.length === 0 && deleteIds.length === 0) return;

    const map = new Map(blocksRef.current.map((b) => [b._id, b]));
    const upserts = dirtyIds
      .map((id) => map.get(id))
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

    for (const id of dirtyIds) dirtyBlockIdsRef.current.delete(id);
    for (const id of deleteIds) deletedBlockIdsRef.current.delete(id);

    setSyncStatus('saving');
    setSyncError(null);

    try {
      await api.blocks.batch({ pageId, upserts, deletes: deleteIds });
      if (dirtyBlockIdsRef.current.size === 0 && deletedBlockIdsRef.current.size === 0) {
        setSyncStatus('saved');
      }
    } catch (err) {
      for (const id of dirtyIds) dirtyBlockIdsRef.current.add(id);
      for (const id of deleteIds) deletedBlockIdsRef.current.add(id);
      setSyncStatus('error');
      setSyncError(err instanceof Error ? err.message : 'Sync failed');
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
      if (dirtyBlockIdsRef.current.size === 0 && deletedBlockIdsRef.current.size === 0) {
        setSyncStatus('saved');
      }
    } catch (err) {
      for (const [id, patch] of entries) {
        const existing = pendingPageUpdatesRef.current.get(id) ?? {};
        pendingPageUpdatesRef.current.set(id, { ...patch, ...existing });
      }
      setSyncStatus('error');
      setSyncError(err instanceof Error ? err.message : 'Failed to save page');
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

      const savedId = await AsyncStorage.getItem(`pn_last_page_${user._id}`);
      const exists = savedId && fetched.some((p) => p._id === savedId);

      if (exists && savedId) {
        setActivePageId(savedId);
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
      setSyncError(err instanceof Error ? err.message : 'Failed to load blocks');
    } finally {
      setLoadingBlocks(false);
    }
  }, []);

  useEffect(() => {
    if (!activePageId || !user) return;
    void AsyncStorage.setItem(`pn_last_page_${user._id}`, activePageId);
    void loadBlocksForPage(activePageId);
  }, [activePageId, loadBlocksForPage, user]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await loadPages();
      if (activePageIdRef.current) {
        await loadBlocksForPage(activePageIdRef.current);
      }
    } finally {
      setRefreshing(false);
    }
  }, [loadBlocksForPage, loadPages]);

  const handleSelectPage = useCallback(
    async (nextPageId: string) => {
      setActiveSharedPageId(null);
      setSharedDetail(null);
      setSharedError(null);
      if (nextPageId === activePageIdRef.current) return;
      await Promise.all([
        flushBlockSync(activePageIdRef.current),
        flushPageMetaSync(),
      ]);
      setFocusedBlockId(null);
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
      setFocusedBlockId(null);
      setSharedError(null);
      setLoadingShared(true);
      try {
        const detail = await api.shared.getPageBlocks(sharedPageId);
        setSharedDetail(detail);
      } catch (err) {
        setSharedDetail(null);
        setSharedError(err instanceof Error ? err.message : 'Unable to open shared note');
      } finally {
        setLoadingShared(false);
      }
    },
    [flushBlockSync, flushPageMetaSync]
  );

  const handleOpenShareLink = useCallback(
    async (linkOrToken: string) => {
      const token = extractShareToken(linkOrToken);
      if (!token) return;
      await Promise.all([
        flushBlockSync(activePageIdRef.current),
        flushPageMetaSync(),
      ]);
      setActivePageId(null);
      setActiveSharedPageId(token);
      setFocusedBlockId(null);
      setSharedError(null);
      setLoadingShared(true);
      try {
        const detail = await api.shared.getByToken(token);
        setSharedDetail(detail);
      } catch (err) {
        setSharedDetail(null);
        setSharedError(err instanceof Error ? err.message : 'Unable to open shared link');
      } finally {
        setLoadingShared(false);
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
      const pageId = activePageIdRef.current;
      if (!pageId) return;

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

  const handleArchivePage = useCallback(async (pageId: string) => {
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
  }, []);

  const handleRestorePage = useCallback(async (pageId: string) => {
    const { page: restored } = await api.pages.update(pageId, { isArchived: false });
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

      if (blockTimerRef.current) clearTimeout(blockTimerRef.current);
      blockTimerRef.current = setTimeout(() => {
        void flushBlockSync(activePageIdRef.current);
      }, BLOCK_SYNC_DEBOUNCE_MS);
    },
    [flushBlockSync]
  );

  const handleUploadImageAsset = useCallback(
    async (asset: LocalImageAsset): Promise<UploadedImagePayload> => {
      setSyncStatus('saving');
      try {
        const res = await api.uploads.image(asset);
        setSyncStatus('saved');
        return { url: res.url, publicId: res.publicId };
      } catch (err) {
        setSyncStatus('error');
        setSyncError(err instanceof Error ? err.message : 'Image upload failed');
        throw err;
      }
    },
    []
  );

  const handlePickCoverImage = useCallback(async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) return;

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.85,
    });
    if (result.canceled || !result.assets?.[0]) return;

    const asset = result.assets[0];
    const uploaded = await handleUploadImageAsset({
      uri: asset.uri,
      fileName: asset.fileName,
      mimeType: asset.mimeType,
    });
    handleUpdateActivePage({ coverUrl: uploaded.url });
  }, [handleUpdateActivePage, handleUploadImageAsset]);

  const handleUpdateBlockProperties = useCallback(
    (
      blockId: string,
      updates: Partial<BlockProperties>,
      immediate?: boolean
    ) => {
      const next = blocksRef.current.map((b) =>
        b._id === blockId
          ? { ...b, properties: { ...b.properties, ...updates } }
          : b
      );
      handleBlocksChange(next, { immediate });
    },
    [handleBlocksChange]
  );

  const handleOpenBlockActions = useCallback((blockId: string) => {
    setActionSheetBlockId(blockId);
  }, []);

  const handleOpenImageViewer = useCallback(
    (blockId: string, aspectRatio: number | null) => {
      setImageViewerState({ blockId, aspectRatio });
    },
    []
  );

  const handleTextChange = useCallback(
    (blockId: string, nextText: string) => {
      const next = blocksRef.current.map((b) =>
        b._id === blockId
          ? { ...b, properties: { ...b.properties, text: nextText } }
          : b
      );
      handleBlocksChange(next, { immediate: false });

      if (nextText === '/') {
        setSlashInitialQuery('');
        setSlashModalBlockId(blockId);
      } else if (nextText.startsWith('/')) {
        setSlashInitialQuery(nextText.slice(1));
      }
    },
    [handleBlocksChange]
  );

  const handleEnterKey = useCallback(
    (blockId: string) => {
      const pageId = activePageIdRef.current;
      if (!pageId) return;
      const currentBlocks = blocksRef.current;
      const current = currentBlocks.find((b) => b._id === blockId);
      if (!current) return;

      const isList =
        current.type === 'bulleted_list' ||
        current.type === 'numbered_list' ||
        current.type === 'to_do';

      if (isList && (current.properties.text ?? '').trim() === '') {
        const next = transformBlockType(currentBlocks, blockId, 'paragraph');
        handleBlocksChange(next, { immediate: true });
        focusBlock(blockId);
        return;
      }

      const nextType: BlockType = isList ? current.type : 'paragraph';
      const newBlock = createBlockItem(pageId, {
        type: nextType,
        properties: nextType === 'to_do' ? { text: '', checked: false } : { text: '' },
      });
      const next = insertSiblingAfter(currentBlocks, blockId, newBlock);
      handleBlocksChange(next, { immediate: true });
      focusBlock(newBlock._id);
    },
    [focusBlock, handleBlocksChange]
  );

  const handleDeleteBlock = useCallback(
    (blockId: string) => {
      const pageId = activePageIdRef.current;
      if (!pageId) return;
      const currentBlocks = blocksRef.current;
      const flattened = flattenedBlocksRef.current;
      const idx = flattened.findIndex((entry) => entry.block._id === blockId);
      const prevId = idx > 0 ? flattened[idx - 1]?.block._id : null;

      if (currentBlocks.length <= 1) {
        const replacementId = generateBlockId();
        const reset = [
          createBlockItem(pageId, {
            _id: replacementId,
            type: 'paragraph',
            properties: { text: '' },
          }),
        ];
        handleBlocksChange(reset, { immediate: true, deletedIds: [blockId] });
        focusBlock(replacementId);
        return;
      }

      const { nextBlocks, deletedIds } = deleteBlockPromoteChildren(
        currentBlocks,
        blockId
      );
      handleBlocksChange(nextBlocks, { immediate: true, deletedIds });
      if (prevId) focusBlock(prevId);
    },
    [focusBlock, handleBlocksChange]
  );

  const handleBackspaceEmpty = useCallback(
    (blockId: string) => {
      const currentBlocks = blocksRef.current;
      const target = currentBlocks.find((b) => b._id === blockId);
      if (!target) return;

      if (target.type !== 'paragraph' && target.type !== 'divider') {
        const converted = transformBlockType(currentBlocks, blockId, 'paragraph');
        handleBlocksChange(converted, { immediate: true });
        focusBlock(blockId);
        return;
      }

      if (target.parentId) {
        const outdented = outdentBlock(currentBlocks, blockId);
        handleBlocksChange(outdented, { immediate: true });
        focusBlock(blockId);
        return;
      }

      handleDeleteBlock(blockId);
    },
    [focusBlock, handleBlocksChange, handleDeleteBlock]
  );

  const handleSlashSelect = useCallback(
    async (chosenType: BlockType) => {
      const blockId = slashModalBlockId;
      const pageId = activePageIdRef.current;
      setSlashModalBlockId(null);
      setSlashInitialQuery('');
      if (!blockId || !pageId) return;

      const currentBlocks = blocksRef.current;
      const target = currentBlocks.find((b) => b._id === blockId);
      if (!target) return;

      const cleanedText = (target.properties.text ?? '')
        .replace(/^\/[^\s]*\s?/, '')
        .trimStart();

      if (chosenType === 'page') {
        const { page: subpage } = await api.pages.create({
          title: 'Untitled Sub-page',
          icon: '📄',
          parentPageId: pageId,
        });
        setPages((prev) => [subpage, ...prev]);
        const next = transformBlockType(blocksRef.current, blockId, 'page', {
          text: subpage.title,
          targetPageId: subpage._id,
        });
        handleBlocksChange(next, { immediate: true });
        return;
      }

      const next = transformBlockType(currentBlocks, blockId, chosenType, {
        text: chosenType === 'divider' || chosenType === 'image' ? '' : cleanedText,
      });
      handleBlocksChange(next, { immediate: true });

      if (chosenType !== 'divider' && chosenType !== 'image') {
        focusBlock(blockId);
      }
    },
    [focusBlock, handleBlocksChange, slashModalBlockId]
  );

  const handleInsertImageBlockFromToolbar = useCallback(() => {
    const pageId = activePageIdRef.current;
    if (!pageId) return;
    const flattened = flattenedBlocksRef.current;
    const anchorId =
      focusedBlockId ?? flattened[flattened.length - 1]?.block._id ?? null;
    const imgBlock = createBlockItem(pageId, {
      type: 'image',
      properties: { width: 100 },
    });
    const next = insertSiblingAfter(blocksRef.current, anchorId, imgBlock);
    handleBlocksChange(next, { immediate: true });
    setFocusedBlockId(imgBlock._id);
  }, [focusedBlockId, handleBlocksChange]);

  const handleAddSiblingFromToolbar = useCallback(() => {
    const pageId = activePageIdRef.current;
    if (!pageId) return;
    const flattened = flattenedBlocksRef.current;
    const anchorId =
      focusedBlockId ?? flattened[flattened.length - 1]?.block._id ?? null;
    const newBlk = createBlockItem(pageId, {
      type: 'paragraph',
      properties: { text: '' },
    });
    const next = insertSiblingAfter(blocksRef.current, anchorId, newBlk);
    handleBlocksChange(next, { immediate: true });
    focusBlock(newBlk._id);
  }, [focusBlock, focusedBlockId, handleBlocksChange]);

  const handleJumpToHeading = useCallback(
    (blockId: string) => {
      if (activeSharedPageId) {
        readOnlyListRef.current?.scrollToBlock(blockId);
        return;
      }
      const idx = flattenedBlocksRef.current.findIndex(
        (entry) => entry.block._id === blockId
      );
      if (idx >= 0) {
        editorFlatListRef.current?.scrollToIndex({
          index: idx,
          animated: true,
          viewPosition: 0.08,
        });
      }
      focusBlock(blockId);
    },
    [activeSharedPageId, focusBlock]
  );

  const handleRemoveCover = useCallback(() => {
    handleUpdateActivePage({ coverUrl: null });
  }, [handleUpdateActivePage]);

  const handleOpenIconPicker = useCallback(() => {
    setIconPickerOpen(true);
  }, []);

  const handleTitleChange = useCallback(
    (title: string) => {
      handleUpdateActivePage({ title });
    },
    [handleUpdateActivePage]
  );

  const renderBlockItem = useCallback(
    ({ item }: ListRenderItemInfo<FlattenedBlockEntry>) => {
      const { block, depth, numberedIndex } = item;
      const targetPage =
        block.type === 'page' && block.properties.targetPageId
          ? pageById.get(block.properties.targetPageId)
          : undefined;

      return (
        <BlockRow
          block={block}
          depth={depth}
          numberedIndex={numberedIndex}
          isFocused={focusedBlockId === block._id}
          targetPage={targetPage}
          registerInputRef={registerInputRef}
          onFocusBlock={setFocusedBlockId}
          onTextChange={handleTextChange}
          onEnterKey={handleEnterKey}
          onBackspaceEmpty={handleBackspaceEmpty}
          onUpdateProperties={handleUpdateBlockProperties}
          onUploadImageAsset={handleUploadImageAsset}
          onDeleteBlock={handleDeleteBlock}
          onOpenBlockActions={handleOpenBlockActions}
          onSelectPage={handleSelectPage}
          onOpenImage={handleOpenImageViewer}
        />
      );
    },
    [
      focusedBlockId,
      handleBackspaceEmpty,
      handleDeleteBlock,
      handleEnterKey,
      handleOpenBlockActions,
      handleOpenImageViewer,
      handleSelectPage,
      handleTextChange,
      handleUpdateBlockProperties,
      handleUploadImageAsset,
      pageById,
      registerInputRef,
    ]
  );

  const keyExtractor = useCallback(
    (item: FlattenedBlockEntry) => item.block._id,
    []
  );

  const sharedListHeader = useMemo(() => {
    if (!sharedDetail) return null;
    return (
      <>
        {sharedDetail.page.coverUrl && (
          <Image
            source={{ uri: resolveMediaUrl(sharedDetail.page.coverUrl) }}
            resizeMode="cover"
            className="h-36 w-full bg-card"
          />
        )}
        <View className="px-4 pb-4 pt-6">
          {sharedDetail.owner && (
            <Text className="mb-2 text-xs text-muted-foreground">
              View only · Shared by {sharedDetail.owner.name} ({sharedDetail.owner.email})
            </Text>
          )}
          <View className="flex-row items-start gap-3">
            <Text className="text-3xl">{sharedDetail.page.icon || '📄'}</Text>
            <Text className="flex-1 text-3xl font-bold text-foreground">
              {sharedDetail.page.title || 'Untitled'}
            </Text>
          </View>
        </View>
      </>
    );
  }, [sharedDetail]);

  if (!user) return null;

  const actionSheetBlock = actionSheetBlockId
    ? blocks.find((b) => b._id === actionSheetBlockId) ?? null
    : null;

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'left', 'right']}>
      {/* Sticky Top App Bar */}
      <View className="h-13 flex-row items-center justify-between border-b border-border bg-background px-3 py-2">
        <View className="flex-1 flex-row items-center gap-2 pr-2">
          <Pressable
            onPress={() => setDrawerOpen(true)}
            accessibilityLabel="Open workspace drawer"
            className="h-9 w-9 items-center justify-center rounded-md active:bg-accent"
          >
            <Menu size={20} color="#EBEBEB" />
          </Pressable>

          {activePage ? (
            <Pressable
              onPress={() => setDrawerOpen(true)}
              className="flex-1 flex-row items-center gap-1.5"
            >
              <Text className="text-base">{activePage.icon || '📄'}</Text>
              <Text numberOfLines={1} className="flex-1 text-sm font-medium text-foreground">
                {activePage.title || 'Untitled'}
              </Text>
            </Pressable>
          ) : sharedDetail ? (
            <View className="flex-1 flex-row items-center gap-1.5">
              <Text className="text-base">{sharedDetail.page.icon || '📄'}</Text>
              <Text numberOfLines={1} className="flex-1 text-sm font-medium text-foreground">
                {sharedDetail.page.title || 'Untitled'}
              </Text>
            </View>
          ) : null}
        </View>

        <View className="flex-row items-center gap-1.5">
          {activeSharedPageId && (
            <View className="flex-row items-center gap-1 rounded-full bg-secondary px-2 py-1">
              <Eye size={12} color="#9B9B9B" />
              <Text className="text-[10px] text-muted-foreground">View only</Text>
            </View>
          )}
          {!activeSharedPageId && syncStatus === 'saving' && (
            <View className="flex-row items-center gap-1 px-2">
              <ActivityIndicator size="small" color="#FBBF24" />
              <Text className="text-[11px] text-amber-400">Saving</Text>
            </View>
          )}
          {syncStatus === 'saved' && (
            <View className="flex-row items-center gap-1 px-2">
              <Check size={13} color="#34D399" />
              <Text className="text-[11px] text-emerald-400">Saved</Text>
            </View>
          )}
          {syncStatus === 'error' && (
            <Pressable
              onPress={() => {
                void flushPageMetaSync();
                if (activePage) void flushBlockSync(activePage._id);
              }}
              className="flex-row items-center gap-1 rounded bg-destructive/20 px-2 py-1"
            >
              <AlertCircle size={13} color="#E04F4F" />
              <Text className="text-[11px] text-destructive">Retry</Text>
            </Pressable>
          )}

          {activePage ? (
            <>
              <Pressable
                onPress={() => setShareModalOpen(true)}
                accessibilityLabel="Share page"
                className="h-9 w-9 items-center justify-center rounded-md active:bg-accent"
              >
                <Share2 size={18} color="#EBEBEB" />
              </Pressable>

              <Pressable
                onPress={() => setOutlineOpen(true)}
                accessibilityLabel="Open heading outline"
                className="h-9 w-9 items-center justify-center rounded-md active:bg-accent"
              >
                <ListTree size={18} color="#EBEBEB" />
              </Pressable>

              <Pressable
                onPress={() => setPageActionsOpen(true)}
                accessibilityLabel="Page actions"
                className="h-9 w-9 items-center justify-center rounded-md active:bg-accent"
              >
                <MoreHorizontal size={18} color="#EBEBEB" />
              </Pressable>
            </>
          ) : sharedDetail ? (
            <Pressable
              onPress={() => setOutlineOpen(true)}
              accessibilityLabel="Open heading outline"
              className="h-9 w-9 items-center justify-center rounded-md active:bg-accent"
            >
              <ListTree size={18} color="#EBEBEB" />
            </Pressable>
          ) : null}
        </View>
      </View>

      {/* Main Content + Keyboard Toolbar */}
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        className="flex-1"
      >
        {loadingPages ? (
          <View className="gap-4 p-6">
            <Skeleton className="h-10 w-56" />
            <Skeleton className="h-5 w-full" />
            <Skeleton className="h-5 w-4/5" />
            <Skeleton className="h-5 w-3/5" />
          </View>
        ) : activeSharedPageId ? (
          loadingShared ? (
            <View className="flex-1 flex-row items-center justify-center gap-2">
              <ActivityIndicator size="small" color="#EBEBEB" />
              <Text className="text-xs text-muted-foreground">Loading shared note...</Text>
            </View>
          ) : sharedError || !sharedDetail ? (
            <View className="flex-1 items-center justify-center px-6">
              <Text className="text-base font-semibold text-foreground">
                Cannot open shared note
              </Text>
              <Text className="mt-1 text-center text-xs text-muted-foreground">
                {sharedError || 'This link may be invalid or access was revoked.'}
              </Text>
              <Button
                variant="secondary"
                className="mt-4"
                onPress={() => {
                  setActiveSharedPageId(null);
                  setSharedDetail(null);
                  const first = activePages[0];
                  if (first) setActivePageId(first._id);
                }}
              >
                <Text>Back to My Notes</Text>
              </Button>
            </View>
          ) : (
            <ReadOnlyBlockList
              ref={readOnlyListRef}
              blocks={sharedDetail.blocks}
              listHeader={sharedListHeader}
            />
          )
        ) : !activePage ? (
          <View className="flex-1 items-center justify-center px-6">
            <Text className="text-lg font-semibold text-foreground">
              No active pages
            </Text>
            <Text className="mt-1 text-center text-sm text-muted-foreground">
              Create a new page or restore one from Trash.
            </Text>
            <Button onPress={() => void handleCreatePage(null)} className="mt-4">
              <FilePlus2 size={16} color="#191919" />
              <Text>Create New Page</Text>
            </Button>
          </View>
        ) : (
          <>
            {activePage.isArchived && (
              <View className="flex-row items-center justify-between border-b border-amber-800/60 bg-amber-950/40 px-4 py-2">
                <Text className="flex-1 pr-2 text-xs text-amber-200">
                  This page is in Trash.
                </Text>
                <Button
                  size="sm"
                  variant="outline"
                  onPress={() => void handleRestorePage(activePage._id)}
                  className="h-8 border-amber-700/60"
                >
                  <RotateCcw size={13} color="#FDE68A" />
                  <Text className="text-xs text-amber-100">Restore</Text>
                </Button>
              </View>
            )}

            <FlatList
              ref={editorFlatListRef}
              className="flex-1"
              data={loadingBlocks ? [] : flattenedBlocks}
              keyExtractor={keyExtractor}
              renderItem={renderBlockItem}
              extraData={focusedBlockId}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 64 }}
              initialNumToRender={14}
              maxToRenderPerBatch={10}
              updateCellsBatchingPeriod={50}
              windowSize={9}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={() => void handleRefresh()}
                  tintColor="#EBEBEB"
                />
              }
              onScrollToIndexFailed={(info) => {
                editorFlatListRef.current?.scrollToOffset({
                  offset: info.averageItemLength * info.index,
                  animated: true,
                });
                setTimeout(() => {
                  editorFlatListRef.current?.scrollToIndex({
                    index: info.index,
                    animated: true,
                    viewPosition: 0.08,
                  });
                }, 120);
              }}
              ListHeaderComponent={
                <EditablePageHeader
                  page={activePage}
                  childPages={childPages}
                  onRemoveCover={handleRemoveCover}
                  onOpenIconPicker={handleOpenIconPicker}
                  onTitleChange={handleTitleChange}
                  onSelectPage={handleSelectPage}
                />
              }
              ListFooterComponent={
                loadingBlocks ? (
                  <View className="flex-row items-center gap-2 px-2 py-6">
                    <ActivityIndicator size="small" color="#9B9B9B" />
                    <Text className="text-xs text-muted-foreground">
                      Loading blocks from MongoDB...
                    </Text>
                  </View>
                ) : (
                  <Pressable
                    onPress={handleAddSiblingFromToolbar}
                    className="mt-3 flex-row items-center gap-2 rounded-lg px-3 py-3 active:bg-accent/40"
                  >
                    <Plus size={16} color="#737373" />
                    <Text className="text-sm text-muted-foreground">Tap to add a block</Text>
                  </Pressable>
                )
              }
            />

            <EditorToolbar
              hasFocusedBlock={Boolean(focusedBlockId)}
              onOpenSlashMenu={() => {
                const targetId =
                  focusedBlockId ??
                  flattenedBlocks[flattenedBlocks.length - 1]?.block._id ??
                  null;
                if (targetId) {
                  setSlashInitialQuery('');
                  setSlashModalBlockId(targetId);
                }
              }}
              onIndent={() => {
                if (!focusedBlockId) return;
                const next = indentBlock(blocks, focusedBlockId);
                if (next !== blocks) handleBlocksChange(next, { immediate: true });
              }}
              onOutdent={() => {
                if (!focusedBlockId) return;
                const next = outdentBlock(blocks, focusedBlockId);
                if (next !== blocks) handleBlocksChange(next, { immediate: true });
              }}
              onMoveUp={() => {
                if (!focusedBlockId) return;
                const next = moveBlockByOffset(blocks, focusedBlockId, 'up');
                if (next !== blocks) handleBlocksChange(next, { immediate: true });
              }}
              onMoveDown={() => {
                if (!focusedBlockId) return;
                const next = moveBlockByOffset(blocks, focusedBlockId, 'down');
                if (next !== blocks) handleBlocksChange(next, { immediate: true });
              }}
              onInsertImage={handleInsertImageBlockFromToolbar}
              onAddSibling={handleAddSiblingFromToolbar}
              onDeleteFocused={() => {
                if (focusedBlockId) handleDeleteBlock(focusedBlockId);
              }}
            />
          </>
        )}
      </KeyboardAvoidingView>

      {/* Sidebar Drawer */}
      <SidebarDrawer
        visible={drawerOpen}
        user={user}
        pages={activePages}
        sharedPages={sharedPages}
        archivedPages={archivedPages}
        activePageId={activePageId}
        activeSharedPageId={activeSharedPageId}
        loading={loadingPages}
        onClose={() => setDrawerOpen(false)}
        onSelectPage={(id) => void handleSelectPage(id)}
        onSelectSharedPage={(id) => void handleSelectSharedPage(id)}
        onOpenShareLink={(link) => void handleOpenShareLink(link)}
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

      {activePage && (
        <SharePageModal
          visible={shareModalOpen}
          pageId={activePage._id}
          pageTitle={activePage.title}
          currentUser={user}
          onClose={() => setShareModalOpen(false)}
        />
      )}

      {/* Right-Side Heading Outline Modal */}
      <HeadingOutlineModal
        visible={outlineOpen}
        blocks={sharedDetail ? sharedDetail.blocks : blocks}
        activeBlockId={focusedBlockId}
        onClose={() => setOutlineOpen(false)}
        onJumpToHeading={handleJumpToHeading}
      />

      {/* Slash Command Sheet */}
      <SlashMenuModal
        visible={Boolean(slashModalBlockId)}
        initialQuery={slashInitialQuery}
        onClose={() => {
          setSlashModalBlockId(null);
          setSlashInitialQuery('');
        }}
        onSelect={(type) => void handleSlashSelect(type)}
      />

      {/* Icon Picker Modal */}
      <Modal
        visible={iconPickerOpen}
        transparent
        animationType="fade"
        supportedOrientations={['portrait', 'portrait-upside-down', 'landscape', 'landscape-left', 'landscape-right']}
        onRequestClose={() => setIconPickerOpen(false)}
      >
        <View className="flex-1 items-center justify-center bg-black/65 px-6">
          <View className="w-full max-w-sm rounded-xl border border-border bg-card p-4">
            <View className="mb-3 flex-row items-center justify-between">
              <Text className="text-sm font-semibold text-foreground">Choose Icon</Text>
              <Pressable onPress={() => setIconPickerOpen(false)}>
                <X size={18} color="#9B9B9B" />
              </Pressable>
            </View>
            <View className="flex-row flex-wrap justify-between gap-2">
              {PRESET_ICONS.map((emoji) => (
                <Pressable
                  key={emoji}
                  onPress={() => {
                    handleUpdateActivePage({ icon: emoji });
                    setIconPickerOpen(false);
                  }}
                  className="h-11 w-11 items-center justify-center rounded-lg bg-background active:bg-accent"
                >
                  <Text className="text-2xl">{emoji}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        </View>
      </Modal>

      {/* Page Actions Sheet */}
      <Modal
        visible={pageActionsOpen}
        transparent
        animationType="slide"
        supportedOrientations={['portrait', 'portrait-upside-down', 'landscape', 'landscape-left', 'landscape-right']}
        onRequestClose={() => setPageActionsOpen(false)}
      >
        <View className="flex-1 justify-end bg-black/60">
          <Pressable className="flex-1" onPress={() => setPageActionsOpen(false)} />
          <View className="gap-1 rounded-t-2xl border-t border-border bg-card p-4 pb-8">
            {syncError && (
              <Text className="mb-2 text-xs text-destructive">{syncError}</Text>
            )}
            <Pressable
              onPress={() => {
                setPageActionsOpen(false);
                void handlePickCoverImage();
              }}
              className="flex-row items-center gap-3 rounded-lg px-3 py-3 active:bg-accent"
            >
              <ImagePlus size={18} color="#EBEBEB" />
              <Text className="text-sm text-foreground">
                {activePage?.coverUrl ? 'Change cover image' : 'Add cover image'}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setPageActionsOpen(false);
                if (activePage) void handleCreatePage(activePage._id);
              }}
              className="flex-row items-center gap-3 rounded-lg px-3 py-3 active:bg-accent"
            >
              <FilePlus2 size={18} color="#EBEBEB" />
              <Text className="text-sm text-foreground">New sub-page</Text>
            </Pressable>
            <Separator className="my-1" />
            {activePage?.isArchived ? (
              <Pressable
                onPress={() => {
                  setPageActionsOpen(false);
                  void handleRestorePage(activePage._id);
                }}
                className="flex-row items-center gap-3 rounded-lg px-3 py-3 active:bg-accent"
              >
                <RotateCcw size={18} color="#EBEBEB" />
                <Text className="text-sm text-foreground">Restore from Trash</Text>
              </Pressable>
            ) : (
              <Pressable
                onPress={() => {
                  setPageActionsOpen(false);
                  if (activePage) void handleArchivePage(activePage._id);
                }}
                className="flex-row items-center gap-3 rounded-lg px-3 py-3 active:bg-destructive/20"
              >
                <Trash2 size={18} color="#E04F4F" />
                <Text className="text-sm text-destructive">Move page to Trash</Text>
              </Pressable>
            )}
          </View>
        </View>
      </Modal>

      {/* Block Actions Sheet */}
      <Modal
        visible={Boolean(actionSheetBlock)}
        transparent
        animationType="slide"
        supportedOrientations={['portrait', 'portrait-upside-down', 'landscape', 'landscape-left', 'landscape-right']}
        onRequestClose={() => setActionSheetBlockId(null)}
      >
        <View className="flex-1 justify-end bg-black/60">
          <Pressable className="flex-1" onPress={() => setActionSheetBlockId(null)} />
          {actionSheetBlock && (
            <View className="max-h-[75%] rounded-t-2xl border-t border-border bg-card p-4 pb-8">
              <View className="mb-2 flex-row items-center justify-between">
                <Text className="text-sm font-semibold text-foreground">
                  Block Actions
                </Text>
                <Pressable onPress={() => setActionSheetBlockId(null)}>
                  <X size={18} color="#9B9B9B" />
                </Pressable>
              </View>

              <ScrollView>
                <View className="flex-row flex-wrap gap-1.5 pb-3">
                  {SLASH_COMMANDS.filter(
                    (c) => c.type !== 'page' && c.type !== 'image'
                  ).map((cmd) => (
                    <Pressable
                      key={cmd.type}
                      onPress={() => {
                        const next = transformBlockType(
                          blocks,
                          actionSheetBlock._id,
                          cmd.type
                        );
                        handleBlocksChange(next, { immediate: true });
                        setActionSheetBlockId(null);
                      }}
                      className="flex-row items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-2 active:bg-accent"
                    >
                      {cmd.icon}
                      <Text className="text-xs text-foreground">{cmd.label}</Text>
                    </Pressable>
                  ))}
                </View>

                <Separator className="my-2" />

                <Pressable
                  onPress={() => {
                    const next = indentBlock(blocks, actionSheetBlock._id);
                    if (next !== blocks) handleBlocksChange(next, { immediate: true });
                    setActionSheetBlockId(null);
                  }}
                  className="flex-row items-center gap-3 rounded-lg px-3 py-2.5 active:bg-accent"
                >
                  <Indent size={17} color="#EBEBEB" />
                  <Text className="text-sm text-foreground">Indent</Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    const next = outdentBlock(blocks, actionSheetBlock._id);
                    if (next !== blocks) handleBlocksChange(next, { immediate: true });
                    setActionSheetBlockId(null);
                  }}
                  className="flex-row items-center gap-3 rounded-lg px-3 py-2.5 active:bg-accent"
                >
                  <Outdent size={17} color="#EBEBEB" />
                  <Text className="text-sm text-foreground">Outdent</Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    const next = moveBlockByOffset(blocks, actionSheetBlock._id, 'up');
                    if (next !== blocks) handleBlocksChange(next, { immediate: true });
                    setActionSheetBlockId(null);
                  }}
                  className="flex-row items-center gap-3 rounded-lg px-3 py-2.5 active:bg-accent"
                >
                  <ArrowUp size={17} color="#EBEBEB" />
                  <Text className="text-sm text-foreground">Move Up</Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    const next = moveBlockByOffset(blocks, actionSheetBlock._id, 'down');
                    if (next !== blocks) handleBlocksChange(next, { immediate: true });
                    setActionSheetBlockId(null);
                  }}
                  className="flex-row items-center gap-3 rounded-lg px-3 py-2.5 active:bg-accent"
                >
                  <ArrowDown size={17} color="#EBEBEB" />
                  <Text className="text-sm text-foreground">Move Down</Text>
                </Pressable>

                <Separator className="my-2" />

                <Pressable
                  onPress={() => {
                    const id = actionSheetBlock._id;
                    setActionSheetBlockId(null);
                    handleDeleteBlock(id);
                  }}
                  className="flex-row items-center gap-3 rounded-lg px-3 py-2.5 active:bg-destructive/20"
                >
                  <Trash2 size={17} color="#E04F4F" />
                  <Text className="text-sm text-destructive">Delete Block</Text>
                </Pressable>
              </ScrollView>
            </View>
          )}
        </View>
      </Modal>

      <ImageViewerModal
        visible={Boolean(imageViewerState && galleryImages.length > 0)}
        images={galleryImages}
        initialIndex={initialViewerIndex}
        onClose={() => setImageViewerState(null)}
      />
    </SafeAreaView>
  );
}
