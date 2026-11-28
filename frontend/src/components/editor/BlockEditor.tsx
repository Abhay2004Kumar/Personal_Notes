'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import {
  buildBlockTree,
  createBlockItem,
  deleteBlockPromoteChildren,
  flattenVisibleBlockIds,
  generateBlockId,
  getNumberedListIndex,
  indentBlock,
  insertSiblingAfter,
  moveBlockByOffset,
  moveBlockToTarget,
  outdentBlock,
  transformBlockType,
} from '@/lib/blockTree';
import type { BlockItem, BlockProperties, BlockType, PageItem } from '@/types/notion';
import { BlockNode, type SlashMenuState } from './BlockNode';
import { HeadingOutline } from './HeadingOutline';
import type { UploadedImagePayload } from './ImageBlock';

interface BlockEditorProps {
  pageId: string;
  blocks: BlockItem[];
  allPages: PageItem[];
  showOutline: boolean;
  onBlocksChange: (
    nextBlocks: BlockItem[],
    options?: { immediate?: boolean; deletedIds?: string[] }
  ) => void;
  onUploadImage: (file: File) => Promise<UploadedImagePayload>;
  onCreateEmbeddedSubpage: () => Promise<PageItem>;
  onSelectPage: (pageId: string) => void;
}

export function BlockEditor({
  pageId,
  blocks,
  allPages,
  showOutline,
  onBlocksChange,
  onUploadImage,
  onCreateEmbeddedSubpage,
  onSelectPage,
}: BlockEditorProps) {
  const inputRefs = useRef<Map<string, HTMLTextAreaElement>>(new Map());
  const pendingFocusIdRef = useRef<string | null>(null);
  const [slashMenu, setSlashMenu] = useState<SlashMenuState | null>(null);
  const [autoImageBlockId, setAutoImageBlockId] = useState<string | null>(null);
  const [focusedBlockId, setFocusedBlockId] = useState<string | null>(null);

  const tree = useMemo(() => buildBlockTree(blocks), [blocks]);

  const registerInputRef = useCallback(
    (blockId: string, el: HTMLTextAreaElement | null) => {
      if (el) {
        inputRefs.current.set(blockId, el);
      } else {
        inputRefs.current.delete(blockId);
      }
    },
    []
  );

  const focusBlock = useCallback((blockId: string, caretToEnd = true) => {
    pendingFocusIdRef.current = blockId;
    setFocusedBlockId(blockId);
    requestAnimationFrame(() => {
      const el = inputRefs.current.get(blockId);
      if (el) {
        el.focus();
        if (caretToEnd) {
          const len = el.value.length;
          el.setSelectionRange(len, len);
        }
        pendingFocusIdRef.current = null;
      }
    });
  }, []);

  const handleJumpToHeading = useCallback(
    (blockId: string) => {
      const targetEl = document.querySelector(`[data-block-id="${CSS.escape(blockId)}"]`);
      if (targetEl instanceof HTMLElement) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      focusBlock(blockId);
    },
    [focusBlock]
  );

  useEffect(() => {
    const id = pendingFocusIdRef.current;
    if (id) {
      const el = inputRefs.current.get(id);
      if (el) {
        el.focus();
        const len = el.value.length;
        el.setSelectionRange(len, len);
        pendingFocusIdRef.current = null;
      }
    }
  }, [blocks]);

  useEffect(() => {
    setSlashMenu(null);
    setAutoImageBlockId(null);
    setFocusedBlockId(null);
  }, [pageId]);

  const handleTextChange = useCallback(
    (blockId: string, value: string) => {
      const next = blocks.map((b) =>
        b._id === blockId
          ? { ...b, properties: { ...b.properties, text: value } }
          : b
      );
      onBlocksChange(next, { immediate: false });

      if (value.startsWith('/')) {
        setSlashMenu({
          blockId,
          query: value.slice(1),
          selectedIndex: 0,
        });
      } else {
        const lastSlashMatch = value.match(/(?:^|\s)\/([^\s]*)$/);
        if (lastSlashMatch) {
          setSlashMenu({
            blockId,
            query: lastSlashMatch[1] ?? '',
            selectedIndex: 0,
          });
        } else if (slashMenu?.blockId === blockId) {
          setSlashMenu(null);
        }
      }
    },
    [blocks, onBlocksChange, slashMenu?.blockId]
  );

  const handleUpdateProperties = useCallback(
    (blockId: string, updates: Partial<BlockProperties>, immediate = false) => {
      const next = blocks.map((b) =>
        b._id === blockId
          ? { ...b, properties: { ...b.properties, ...updates } }
          : b
      );
      onBlocksChange(next, { immediate });
    },
    [blocks, onBlocksChange]
  );

  const handleTransformType = useCallback(
    (blockId: string, newType: BlockType) => {
      const next = transformBlockType(blocks, blockId, newType);
      onBlocksChange(next, { immediate: true });
      focusBlock(blockId);
    },
    [blocks, focusBlock, onBlocksChange]
  );

  const handleInsertAfter = useCallback(
    (afterBlockId: string | null, openSlash = false) => {
      const newBlock = createBlockItem(pageId, {
        type: 'paragraph',
        properties: { text: openSlash ? '/' : '' },
      });
      const next = insertSiblingAfter(blocks, afterBlockId, newBlock);
      onBlocksChange(next, { immediate: true });
      if (openSlash) {
        setSlashMenu({ blockId: newBlock._id, query: '', selectedIndex: 0 });
      }
      focusBlock(newBlock._id);
    },
    [blocks, focusBlock, onBlocksChange, pageId]
  );

  const handleEnterKey = useCallback(
    (blockId: string) => {
      const current = tree.byId.get(blockId);
      if (!current) return;

      const isListType =
        current.type === 'bulleted_list' ||
        current.type === 'numbered_list' ||
        current.type === 'to_do';

      if (isListType && (current.properties.text ?? '').trim() === '') {
        const next = transformBlockType(blocks, blockId, 'paragraph');
        onBlocksChange(next, { immediate: true });
        focusBlock(blockId);
        return;
      }

      const nextType: BlockType = isListType ? current.type : 'paragraph';
      const newBlock = createBlockItem(pageId, {
        type: nextType,
        properties: nextType === 'to_do' ? { text: '', checked: false } : { text: '' },
      });
      const next = insertSiblingAfter(blocks, blockId, newBlock);
      onBlocksChange(next, { immediate: true });
      setSlashMenu(null);
      focusBlock(newBlock._id);
    },
    [blocks, focusBlock, onBlocksChange, pageId, tree.byId]
  );

  const handleDeleteBlock = useCallback(
    (blockId: string) => {
      const visibleBefore = flattenVisibleBlockIds(blocks);
      const currentIndex = visibleBefore.indexOf(blockId);
      const prevFocusId = currentIndex > 0 ? visibleBefore[currentIndex - 1] : null;

      if (blocks.length <= 1) {
        // Generate a fresh block ID so the deleted block (and any Cloudinary image)
        // is truly removed from MongoDB + storage rather than overwritten in-place.
        const replacementId = generateBlockId();
        const reset = [
          createBlockItem(pageId, {
            _id: replacementId,
            type: 'paragraph',
            properties: { text: '' },
          }),
        ];
        onBlocksChange(reset, { immediate: true, deletedIds: [blockId] });
        setSlashMenu(null);
        focusBlock(replacementId);
        return;
      }

      const { nextBlocks, deletedIds } = deleteBlockPromoteChildren(blocks, blockId);
      onBlocksChange(nextBlocks, { immediate: true, deletedIds });
      setSlashMenu(null);

      if (prevFocusId) {
        focusBlock(prevFocusId);
      } else {
        const remaining = flattenVisibleBlockIds(nextBlocks);
        if (remaining[0]) focusBlock(remaining[0]);
      }
    },
    [blocks, focusBlock, onBlocksChange, pageId]
  );

  const handleBackspaceEmpty = useCallback(
    (blockId: string) => {
      const current = tree.byId.get(blockId);
      if (!current) return;

      if (current.type !== 'paragraph' && current.type !== 'divider') {
        const converted = transformBlockType(blocks, blockId, 'paragraph');
        onBlocksChange(converted, { immediate: true });
        focusBlock(blockId);
        return;
      }

      if (current.parentId) {
        const outdented = outdentBlock(blocks, blockId);
        onBlocksChange(outdented, { immediate: true });
        focusBlock(blockId);
        return;
      }

      handleDeleteBlock(blockId);
    },
    [blocks, focusBlock, handleDeleteBlock, onBlocksChange, tree.byId]
  );

  const handleIndent = useCallback(
    (blockId: string) => {
      const next = indentBlock(blocks, blockId);
      if (next !== blocks) {
        onBlocksChange(next, { immediate: true });
        focusBlock(blockId);
      }
    },
    [blocks, focusBlock, onBlocksChange]
  );

  const handleOutdent = useCallback(
    (blockId: string) => {
      const next = outdentBlock(blocks, blockId);
      if (next !== blocks) {
        onBlocksChange(next, { immediate: true });
        focusBlock(blockId);
      }
    },
    [blocks, focusBlock, onBlocksChange]
  );

  const handleMoveOffset = useCallback(
    (blockId: string, direction: 'up' | 'down') => {
      const next = moveBlockByOffset(blocks, blockId, direction);
      if (next !== blocks) {
        onBlocksChange(next, { immediate: true });
      }
    },
    [blocks, onBlocksChange]
  );

  const handleMoveDrop = useCallback(
    (sourceId: string, targetId: string, position: 'before' | 'after') => {
      const next = moveBlockToTarget(blocks, sourceId, targetId, position);
      if (next !== blocks) {
        onBlocksChange(next, { immediate: true });
      }
    },
    [blocks, onBlocksChange]
  );

  const handleArrowNav = useCallback(
    (blockId: string, direction: 'up' | 'down') => {
      const visible = flattenVisibleBlockIds(blocks);
      const idx = visible.indexOf(blockId);
      if (idx === -1) return;
      const nextIdx = direction === 'up' ? idx - 1 : idx + 1;
      const targetId = visible[nextIdx];
      if (targetId) {
        focusBlock(targetId);
      }
    },
    [blocks, focusBlock]
  );

  const handleSlashSelect = useCallback(
    async (blockId: string, chosenType: BlockType) => {
      const target = tree.byId.get(blockId);
      if (!target) return;

      const rawText = target.properties.text ?? '';
      const cleanedText = rawText.replace(/(?:^|\s)\/[^\s]*$/, '').trimStart();

      setSlashMenu(null);

      if (chosenType === 'page') {
        const subpage = await onCreateEmbeddedSubpage();
        const next = transformBlockType(blocks, blockId, 'page', {
          text: subpage.title,
          targetPageId: subpage._id,
        });
        onBlocksChange(next, { immediate: true });
        return;
      }

      const next = transformBlockType(blocks, blockId, chosenType, {
        text: chosenType === 'divider' ? '' : cleanedText,
      });
      onBlocksChange(next, { immediate: true });

      if (chosenType === 'image') {
        setAutoImageBlockId(blockId);
      } else if (chosenType !== 'divider') {
        focusBlock(blockId);
      }
    },
    [blocks, focusBlock, onBlocksChange, onCreateEmbeddedSubpage, tree.byId]
  );

  const handlePasteOrDropImageOnBlock = useCallback(
    async (blockId: string, file: File) => {
      const target = tree.byId.get(blockId);
      const uploaded = await onUploadImage(file);
      const alt = file.name.replace(/\.[^.]+$/, '');

      if (target && (target.properties.text ?? '').trim() === '' && target.type === 'paragraph') {
        const next = transformBlockType(blocks, blockId, 'image', {
          url: uploaded.url,
          publicId: uploaded.publicId,
          alt,
          width: 100,
          text: '',
        });
        onBlocksChange(next, { immediate: true });
      } else {
        const imgBlock = createBlockItem(pageId, {
          type: 'image',
          properties: {
            url: uploaded.url,
            publicId: uploaded.publicId,
            alt,
            width: 100,
          },
        });
        const next = insertSiblingAfter(blocks, blockId, imgBlock);
        onBlocksChange(next, { immediate: true });
      }
    },
    [blocks, onBlocksChange, onUploadImage, pageId, tree.byId]
  );

  const lastRootId = tree.rootIds[tree.rootIds.length - 1] ?? null;

  return (
    <div className="mx-auto flex w-full max-w-6xl justify-center gap-8 px-6 pb-32">
      <div
        className="min-w-0 flex-1 max-w-3xl"
        onClick={(e) => {
          if (e.target === e.currentTarget && lastRootId) {
            focusBlock(lastRootId);
          }
        }}
      >
        <div className="space-y-0.5">
          {tree.rootIds.map((rootId) => {
            const block = tree.byId.get(rootId);
            if (!block) return null;

            return (
              <BlockNode
                key={block._id}
                block={block}
                allBlocks={blocks}
                childrenByParent={tree.childrenByParent}
                byId={tree.byId}
                numberedIndex={getNumberedListIndex(blocks, block._id)}
                slashMenu={slashMenu}
                autoImageBlockId={autoImageBlockId}
                allPages={allPages}
                registerInputRef={registerInputRef}
                onTextChange={handleTextChange}
                onUpdateProperties={handleUpdateProperties}
                onTransformType={handleTransformType}
                onInsertAfter={handleInsertAfter}
                onEnterKey={handleEnterKey}
                onBackspaceEmpty={handleBackspaceEmpty}
                onIndent={handleIndent}
                onOutdent={handleOutdent}
                onMoveOffset={handleMoveOffset}
                onMoveDrop={handleMoveDrop}
                onArrowNav={handleArrowNav}
                onDeleteBlock={handleDeleteBlock}
                onSlashSelect={(id, type) => void handleSlashSelect(id, type)}
                onSlashClose={() => setSlashMenu(null)}
                onSlashHoverIndex={(index) =>
                  setSlashMenu((prev) =>
                    prev ? { ...prev, selectedIndex: index } : null
                  )
                }
                onUploadImage={onUploadImage}
                onPasteOrDropImageOnBlock={handlePasteOrDropImageOnBlock}
                onClearAutoImageBlock={() => setAutoImageBlockId(null)}
                onSelectPage={onSelectPage}
                onFocusBlock={setFocusedBlockId}
              />
            );
          })}
        </div>

        {/* Bottom quick-append click area */}
        <button
          type="button"
          onClick={() => handleInsertAfter(lastRootId, false)}
          className="mt-4 flex w-full items-center gap-2 rounded-md px-2 py-3 text-sm text-muted-foreground/60 transition-colors hover:bg-accent/30 hover:text-muted-foreground"
        >
          <Plus className="h-4 w-4" />
          Click to add a block
        </button>
      </div>

      {showOutline && (
        <HeadingOutline
          blocks={blocks}
          activeBlockId={focusedBlockId}
          onJumpToHeading={handleJumpToHeading}
        />
      )}
    </div>
  );
}
