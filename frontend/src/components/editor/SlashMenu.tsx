'use client';

import React, { useEffect, useMemo } from 'react';
import {
  CheckSquare,
  Code2,
  FilePlus2,
  Heading1,
  Heading2,
  Heading3,
  Image as ImageIcon,
  List,
  ListOrdered,
  Minus,
  Quote,
  Type,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { BlockType } from '@/types/notion';

export interface SlashCommandOption {
  type: BlockType;
  label: string;
  description: string;
  keywords: string[];
  icon: React.ReactNode;
}

export const SLASH_COMMANDS: SlashCommandOption[] = [
  {
    type: 'paragraph',
    label: 'Text',
    description: 'Plain paragraph text',
    keywords: ['text', 'paragraph', 'p'],
    icon: <Type className="h-4 w-4" />,
  },
  {
    type: 'h1',
    label: 'Heading 1',
    description: 'Large section heading',
    keywords: ['h1', 'heading1', 'title'],
    icon: <Heading1 className="h-4 w-4" />,
  },
  {
    type: 'h2',
    label: 'Heading 2',
    description: 'Medium section heading',
    keywords: ['h2', 'heading2', 'subtitle'],
    icon: <Heading2 className="h-4 w-4" />,
  },
  {
    type: 'h3',
    label: 'Heading 3',
    description: 'Small section heading',
    keywords: ['h3', 'heading3'],
    icon: <Heading3 className="h-4 w-4" />,
  },
  {
    type: 'bulleted_list',
    label: 'Bulleted List',
    description: 'Unordered bullet item',
    keywords: ['bullet', 'list', 'ul'],
    icon: <List className="h-4 w-4" />,
  },
  {
    type: 'numbered_list',
    label: 'Numbered List',
    description: 'Ordered list item',
    keywords: ['number', 'ordered', 'ol'],
    icon: <ListOrdered className="h-4 w-4" />,
  },
  {
    type: 'to_do',
    label: 'To-do List',
    description: 'Track tasks with checkboxes',
    keywords: ['todo', 'task', 'checkbox', 'check'],
    icon: <CheckSquare className="h-4 w-4" />,
  },
  {
    type: 'code',
    label: 'Code',
    description: 'Monospace code snippet',
    keywords: ['code', 'snippet', 'pre'],
    icon: <Code2 className="h-4 w-4" />,
  },
  {
    type: 'quote',
    label: 'Quote',
    description: 'Capture a callout or quote',
    keywords: ['quote', 'blockquote', 'callout'],
    icon: <Quote className="h-4 w-4" />,
  },
  {
    type: 'divider',
    label: 'Divider',
    description: 'Visual horizontal separator',
    keywords: ['divider', 'hr', 'line', 'separator'],
    icon: <Minus className="h-4 w-4" />,
  },
  {
    type: 'image',
    label: 'Image',
    description: 'Upload, paste, or drop an image',
    keywords: ['image', 'img', 'photo', 'picture', 'upload'],
    icon: <ImageIcon className="h-4 w-4" />,
  },
  {
    type: 'page',
    label: 'Sub-page',
    description: 'Create and embed a nested page',
    keywords: ['page', 'subpage', 'link'],
    icon: <FilePlus2 className="h-4 w-4" />,
  },
];

export function filterSlashCommands(query: string): SlashCommandOption[] {
  const q = query.trim().toLowerCase();
  if (!q) return SLASH_COMMANDS;
  return SLASH_COMMANDS.filter(
    (cmd) =>
      cmd.label.toLowerCase().includes(q) ||
      cmd.type.toLowerCase().includes(q) ||
      cmd.keywords.some((kw) => kw.includes(q))
  );
}

interface SlashMenuProps {
  query: string;
  selectedIndex: number;
  onSelect: (type: BlockType) => void;
  onHoverIndex: (index: number) => void;
}

export function SlashMenu({
  query,
  selectedIndex,
  onSelect,
  onHoverIndex,
}: SlashMenuProps) {
  const items = useMemo(() => filterSlashCommands(query), [query]);

  useEffect(() => {
    if (items.length > 0 && selectedIndex >= items.length) {
      onHoverIndex(0);
    }
  }, [items.length, selectedIndex, onHoverIndex]);

  return (
    <div
      role="listbox"
      aria-label="Slash commands"
      className="z-30 mt-1 w-72 overflow-hidden rounded-lg border bg-popover p-1.5 text-popover-foreground shadow-xl"
      onMouseDown={(e) => e.preventDefault()}
    >
      <div className="px-2 py-1 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
        Basic Blocks {query ? `· "${query}"` : ''}
      </div>

      {items.length === 0 ? (
        <div className="px-2.5 py-3 text-xs text-muted-foreground">
          No matching block types
        </div>
      ) : (
        <div className="max-h-72 overflow-y-auto">
          {items.map((item, idx) => {
            const active = idx === selectedIndex;
            return (
              <button
                key={item.type}
                type="button"
                role="option"
                aria-selected={active}
                onMouseEnter={() => onHoverIndex(idx)}
                onClick={() => onSelect(item.type)}
                className={cn(
                  'flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors',
                  active ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/60'
                )}
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded border bg-background text-foreground shadow-sm">
                  {item.icon}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium leading-tight">
                    {item.label}
                  </span>
                  <span className="block truncate text-[11px] text-muted-foreground">
                    {item.description}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
