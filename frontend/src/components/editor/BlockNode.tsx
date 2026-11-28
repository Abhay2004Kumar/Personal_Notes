'use client';

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  FileText,
  GripVertical,
  Indent,
  Outdent,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import type { BlockItem, BlockProperties, BlockType, PageItem } from '@/types/notion';
import { ImageBlock, type UploadedImagePayload } from './ImageBlock';
import { filterSlashCommands, SLASH_COMMANDS, SlashMenu } from './SlashMenu';

const CODE_LANGUAGES = [
  'typescript',
  'javascript',
  'python',
  'bash',
  'json',
  'html',
  'css',
  'sql',
  'plaintext',
];

export interface SlashMenuState {
  blockId: string;
  query: string;
  selectedIndex: number;
}

interface BlockNodeProps {
  block: BlockItem;
  allBlocks: BlockItem[];
  childrenByParent: Map<string, string[]>;
  byId: Map<string, BlockItem>;
  numberedIndex: number;
  slashMenu: SlashMenuState | null;
  autoImageBlockId: string | null;
  allPages: PageItem[];
  registerInputRef: (blockId: string, el: HTMLTextAreaElement | null) => void;
  onTextChange: (blockId: string, value: string) => void;
  onUpdateProperties: (
    blockId: string,
    updates: Partial<BlockProperties>,
    immediate?: boolean
  ) => void;
  onTransformType: (blockId: string, newType: BlockType) => void;
  onInsertAfter: (blockId: string, openSlash?: boolean) => void;
  onEnterKey: (blockId: string) => void;
  onBackspaceEmpty: (blockId: string) => void;
  onIndent: (blockId: string) => void;
  onOutdent: (blockId: string) => void;
  onMoveOffset: (blockId: string, direction: 'up' | 'down') => void;
  onMoveDrop: (
    sourceId: string,
    targetId: string,
    position: 'before' | 'after'
  ) => void;
  onArrowNav: (blockId: string, direction: 'up' | 'down') => void;
  onDeleteBlock: (blockId: string) => void;
  onSlashSelect: (blockId: string, type: BlockType) => void;
  onSlashClose: () => void;
  onSlashHoverIndex: (index: number) => void;
  onUploadImage: (file: File) => Promise<UploadedImagePayload>;
  onPasteOrDropImageOnBlock: (blockId: string, file: File) => Promise<void>;
  onClearAutoImageBlock: () => void;
  onSelectPage: (pageId: string) => void;
  onFocusBlock: (blockId: string) => void;
}

export function BlockNode(props: BlockNodeProps) {
  const {
    block,
    allBlocks,
    childrenByParent,
    byId,
    numberedIndex,
    slashMenu,
    autoImageBlockId,
    allPages,
    registerInputRef,
    onTextChange,
    onUpdateProperties,
    onTransformType,
    onInsertAfter,
    onEnterKey,
    onBackspaceEmpty,
    onIndent,
    onOutdent,
    onMoveOffset,
    onMoveDrop,
    onArrowNav,
    onDeleteBlock,
    onSlashSelect,
    onSlashClose,
    onSlashHoverIndex,
    onUploadImage,
    onPasteOrDropImageOnBlock,
    onClearAutoImageBlock,
    onSelectPage,
    onFocusBlock,
  } = props;

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [dropIndicator, setDropIndicator] = useState<'before' | 'after' | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const isSlashOpenHere = slashMenu?.blockId === block._id;
  const childIds = childrenByParent.get(block._id) ?? [];

  const syncTextareaHeight = (el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  };

  useLayoutEffect(() => {
    syncTextareaHeight(textareaRef.current);
  }, [block.properties.text, block.type]);

  useEffect(() => {
    const el = textareaRef.current;
    registerInputRef(block._id, el);
    return () => registerInputRef(block._id, null);
  }, [block._id, block.type, registerInputRef]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (isSlashOpenHere && slashMenu) {
      const options = filterSlashCommands(slashMenu.query);
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (options.length > 0) {
          onSlashHoverIndex((slashMenu.selectedIndex + 1) % options.length);
        }
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (options.length > 0) {
          onSlashHoverIndex(
            (slashMenu.selectedIndex - 1 + options.length) % options.length
          );
        }
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        const chosen = options[slashMenu.selectedIndex] ?? options[0];
        if (chosen) {
          onSlashSelect(block._id, chosen.type);
        }
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        onSlashClose();
        return;
      }
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      if (e.shiftKey) {
        onOutdent(block._id);
      } else {
        onIndent(block._id);
      }
      return;
    }

    if (e.key === 'Enter') {
      if (block.type === 'code') {
        if (e.metaKey || e.ctrlKey) {
          e.preventDefault();
          onEnterKey(block._id);
        }
        return;
      }
      if (!e.shiftKey) {
        e.preventDefault();
        onEnterKey(block._id);
      }
      return;
    }

    if (e.key === 'Backspace' && (block.properties.text ?? '') === '') {
      e.preventDefault();
      onBackspaceEmpty(block._id);
      return;
    }

    const el = e.currentTarget;
    if (
      e.key === 'ArrowUp' &&
      el.selectionStart === 0 &&
      el.selectionEnd === 0
    ) {
      e.preventDefault();
      onArrowNav(block._id, 'up');
      return;
    }

    if (
      e.key === 'ArrowDown' &&
      el.selectionStart === el.value.length &&
      el.selectionEnd === el.value.length
    ) {
      e.preventDefault();
      onArrowNav(block._id, 'down');
    }
  };

  const handlePaste = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const file = e.clipboardData.files?.[0];
    if (file && file.type.startsWith('image/')) {
      e.preventDefault();
      await onPasteOrDropImageOnBlock(block._id, file);
    }
  };

  const getTextStyle = (): string => {
    switch (block.type) {
      case 'h1':
        return 'text-3xl font-bold tracking-tight leading-snug';
      case 'h2':
        return 'text-2xl font-semibold tracking-tight leading-snug';
      case 'h3':
        return 'text-xl font-semibold leading-snug';
      case 'quote':
        return 'text-base italic text-foreground/90 leading-relaxed';
      case 'code':
        return 'font-mono text-sm leading-relaxed';
      case 'to_do':
        return cn(
          'text-base leading-relaxed',
          block.properties.checked && 'line-through text-muted-foreground'
        );
      default:
        return 'text-base leading-relaxed';
    }
  };

  const getPlaceholder = (): string => {
    switch (block.type) {
      case 'h1':
        return 'Heading 1';
      case 'h2':
        return 'Heading 2';
      case 'h3':
        return 'Heading 3';
      case 'bulleted_list':
      case 'numbered_list':
        return 'List item';
      case 'to_do':
        return 'To-do';
      case 'quote':
        return 'Quote...';
      case 'code':
        return 'Write code... (Ctrl/Cmd+Enter for next block)';
      default:
        return "Type '/' for commands...";
    }
  };

  const renderBlockContent = () => {
    if (block.type === 'divider') {
      return (
        <div
          className="group/div flex h-7 w-full items-center"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Backspace' || e.key === 'Delete') {
              e.preventDefault();
              onBackspaceEmpty(block._id);
            } else if (e.key === 'Enter') {
              e.preventDefault();
              onEnterKey(block._id);
            }
          }}
        >
          <hr className="w-full border-border" />
        </div>
      );
    }

    if (block.type === 'image') {
      return (
        <ImageBlock
          block={block}
          autoOpenPicker={autoImageBlockId === block._id}
          onPickerOpened={onClearAutoImageBlock}
          onUploadFile={onUploadImage}
          onUpdateProperties={(updates, immediate) =>
            onUpdateProperties(block._id, updates, immediate)
          }
          onDelete={() => onDeleteBlock(block._id)}
        />
      );
    }

    if (block.type === 'page') {
      const targetPage = block.properties.targetPageId
        ? allPages.find((p) => p._id === block.properties.targetPageId)
        : undefined;

      return (
        <button
          type="button"
          onClick={() => {
            if (targetPage) {
              onSelectPage(targetPage._id);
            }
          }}
          className="flex w-full items-center gap-2 rounded-md border bg-secondary/40 px-3 py-2 text-left text-sm font-medium transition-colors hover:bg-secondary"
        >
          <span className="text-base">{targetPage?.icon || '📄'}</span>
          <span className="truncate underline-offset-4 hover:underline">
            {targetPage?.title || block.properties.text || 'Untitled Sub-page'}
          </span>
          {!targetPage && (
            <span className="ml-auto flex items-center gap-1 text-xs text-muted-foreground">
              <FileText className="h-3.5 w-3.5" />
              Page link
            </span>
          )}
        </button>
      );
    }

    if (block.type === 'code') {
      const language = block.properties.language || 'typescript';
      return (
        <div className="my-1 w-full overflow-hidden rounded-lg border bg-[#202020]">
          <div className="flex items-center justify-between border-b px-3 py-1.5 text-xs text-muted-foreground">
            <select
              aria-label="Code language"
              value={language}
              onChange={(e) =>
                onUpdateProperties(block._id, { language: e.target.value }, true)
              }
              className="rounded bg-[#202020] px-1 py-0.5 font-mono text-xs text-foreground focus:outline-none"
            >
              {CODE_LANGUAGES.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(block.properties.text ?? '');
                setCopiedCode(true);
                setTimeout(() => setCopiedCode(false), 1500);
              }}
              className="flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-white/10 hover:text-foreground"
            >
              {copiedCode ? (
                <>
                  <Check className="h-3 w-3 text-emerald-400" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  Copy
                </>
              )}
            </button>
          </div>
          <textarea
            ref={textareaRef}
            rows={1}
            value={block.properties.text ?? ''}
            onFocus={() => onFocusBlock(block._id)}
            onChange={(e) => onTextChange(block._id, e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={getPlaceholder()}
            spellCheck={false}
            className="w-full resize-none bg-transparent p-3 font-mono text-sm leading-relaxed text-foreground placeholder:text-muted-foreground/50 focus:outline-none"
          />
        </div>
      );
    }

    const textarea = (
      <textarea
        ref={textareaRef}
        rows={1}
        value={block.properties.text ?? ''}
        onFocus={() => onFocusBlock(block._id)}
        onChange={(e) => {
          syncTextareaHeight(e.currentTarget);
          onTextChange(block._id, e.target.value);
        }}
        onKeyDown={handleKeyDown}
        onPaste={(e) => void handlePaste(e)}
        placeholder={getPlaceholder()}
        className={cn(
          'w-full resize-none overflow-hidden bg-transparent py-0.5 text-foreground placeholder:text-muted-foreground/40 focus:outline-none',
          getTextStyle()
        )}
      />
    );

    if (block.type === 'bulleted_list') {
      return (
        <div className="flex w-full items-start gap-2">
          <span className="mt-1.5 select-none pl-1 text-base leading-none text-foreground/75">
            •
          </span>
          {textarea}
        </div>
      );
    }

    if (block.type === 'numbered_list') {
      return (
        <div className="flex w-full items-start gap-2">
          <span className="mt-0.5 min-w-[1.25rem] select-none text-right text-sm font-medium text-foreground/75">
            {numberedIndex}.
          </span>
          {textarea}
        </div>
      );
    }

    if (block.type === 'to_do') {
      const checked = Boolean(block.properties.checked);
      return (
        <div className="flex w-full items-start gap-2.5">
          <button
            type="button"
            role="checkbox"
            aria-checked={checked}
            onClick={() =>
              onUpdateProperties(block._id, { checked: !checked }, true)
            }
            className={cn(
              'mt-1.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors',
              checked
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-muted-foreground/50 bg-background hover:border-foreground'
            )}
          >
            {checked && <Check className="h-3 w-3 stroke-[3]" />}
          </button>
          {textarea}
        </div>
      );
    }

    if (block.type === 'quote') {
      return (
        <div className="w-full border-l-[3px] border-foreground/70 pl-3.5 py-0.5">
          {textarea}
        </div>
      );
    }

    return textarea;
  };

  return (
    <div className="relative" data-block-id={block._id}>
      <div
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('application/x-pn-block-id')) {
            e.preventDefault();
            const rect = e.currentTarget.getBoundingClientRect();
            const isTopHalf = e.clientY - rect.top < rect.height / 2;
            setDropIndicator(isTopHalf ? 'before' : 'after');
          } else if (e.dataTransfer.types.includes('Files')) {
            e.preventDefault();
            setDropIndicator('after');
          }
        }}
        onDragLeave={() => setDropIndicator(null)}
        onDrop={(e) => {
          e.preventDefault();
          const pos = dropIndicator ?? 'after';
          setDropIndicator(null);

          const draggedId = e.dataTransfer.getData('application/x-pn-block-id');
          if (draggedId) {
            onMoveDrop(draggedId, block._id, pos);
            return;
          }

          const file = e.dataTransfer.files?.[0];
          if (file && file.type.startsWith('image/')) {
            void onPasteOrDropImageOnBlock(block._id, file);
          }
        }}
        className={cn(
          'group/block relative flex items-start gap-1 rounded-md px-1 py-0.5 transition-colors hover:bg-accent/25',
          dropIndicator === 'before' && 'border-t-2 border-ring',
          dropIndicator === 'after' && 'border-b-2 border-ring'
        )}
      >
        {/* Left Gutter Controls */}
        <div className="mt-1 flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover/block:opacity-100 focus-within:opacity-100">
          <button
            type="button"
            onClick={() => onInsertAfter(block._id, true)}
            title="Add block below"
            aria-label="Add block below"
            className="flex h-6 w-6 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData('application/x-pn-block-id', block._id);
                  e.dataTransfer.effectAllowed = 'move';
                }}
                title="Drag to reorder or click for block actions"
                aria-label="Block menu"
                className="flex h-6 w-6 cursor-grab items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground active:cursor-grabbing"
              >
                <GripVertical className="h-3.5 w-3.5" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-52">
              <DropdownMenuLabel>Turn into</DropdownMenuLabel>
              <div className="max-h-48 overflow-y-auto">
                {SLASH_COMMANDS.filter((c) => c.type !== 'page' && c.type !== 'image').map(
                  (cmd) => (
                    <DropdownMenuItem
                      key={cmd.type}
                      onClick={() => onTransformType(block._id, cmd.type)}
                    >
                      {cmd.icon}
                      <span>{cmd.label}</span>
                    </DropdownMenuItem>
                  )
                )}
              </div>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => onIndent(block._id)}>
                <Indent className="h-4 w-4" />
                Indent (Tab)
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onOutdent(block._id)}>
                <Outdent className="h-4 w-4" />
                Outdent (Shift+Tab)
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onMoveOffset(block._id, 'up')}>
                <ArrowUp className="h-4 w-4" />
                Move Up
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onMoveOffset(block._id, 'down')}>
                <ArrowDown className="h-4 w-4" />
                Move Down
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => onDeleteBlock(block._id)}
                className="text-destructive focus:text-destructive"
              >
                <Trash2 className="h-4 w-4" />
                Delete Block
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Block Body + Slash Menu */}
        <div className="relative min-w-0 flex-1">
          {renderBlockContent()}

          {isSlashOpenHere && slashMenu && (
            <SlashMenu
              query={slashMenu.query}
              selectedIndex={slashMenu.selectedIndex}
              onSelect={(type) => onSlashSelect(block._id, type)}
              onHoverIndex={onSlashHoverIndex}
            />
          )}
        </div>
      </div>

      {/* Nested Child Blocks */}
      {childIds.length > 0 && (
        <div className="ml-6 border-l border-border/70 pl-3">
          {childIds.map((childId) => {
            const child = byId.get(childId);
            if (!child) return null;

            let childNumberedIdx = 1;
            if (child.type === 'numbered_list') {
              let count = 0;
              for (const sid of childIds) {
                const sibling = byId.get(sid);
                if (sibling?.type === 'numbered_list') count += 1;
                else count = 0;
                if (sid === childId) {
                  childNumberedIdx = Math.max(1, count);
                  break;
                }
              }
            }

            return (
              <BlockNode
                key={child._id}
                block={child}
                allBlocks={allBlocks}
                childrenByParent={childrenByParent}
                byId={byId}
                numberedIndex={childNumberedIdx}
                slashMenu={slashMenu}
                autoImageBlockId={autoImageBlockId}
                allPages={allPages}
                registerInputRef={registerInputRef}
                onTextChange={onTextChange}
                onUpdateProperties={onUpdateProperties}
                onTransformType={onTransformType}
                onInsertAfter={onInsertAfter}
                onEnterKey={onEnterKey}
                onBackspaceEmpty={onBackspaceEmpty}
                onIndent={onIndent}
                onOutdent={onOutdent}
                onMoveOffset={onMoveOffset}
                onMoveDrop={onMoveDrop}
                onArrowNav={onArrowNav}
                onDeleteBlock={onDeleteBlock}
                onSlashSelect={onSlashSelect}
                onSlashClose={onSlashClose}
                onSlashHoverIndex={onSlashHoverIndex}
                onUploadImage={onUploadImage}
                onPasteOrDropImageOnBlock={onPasteOrDropImageOnBlock}
                onClearAutoImageBlock={onClearAutoImageBlock}
                onSelectPage={onSelectPage}
                onFocusBlock={onFocusBlock}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
