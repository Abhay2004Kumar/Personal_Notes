'use client';

import React, { useMemo } from 'react';
import { ListTree } from 'lucide-react';
import { flattenVisibleBlockIds } from '@/lib/blockTree';
import { cn } from '@/lib/utils';
import type { BlockItem } from '@/types/notion';

interface HeadingOutlineItem {
  id: string;
  level: 1 | 2 | 3;
  text: string;
}

interface HeadingOutlineProps {
  blocks: BlockItem[];
  activeBlockId: string | null;
  onJumpToHeading: (blockId: string) => void;
}

export function HeadingOutline({
  blocks,
  activeBlockId,
  onJumpToHeading,
}: HeadingOutlineProps) {
  const headings = useMemo<HeadingOutlineItem[]>(() => {
    const byId = new Map(blocks.map((b) => [b._id, b]));
    const orderedIds = flattenVisibleBlockIds(blocks);
    const items: HeadingOutlineItem[] = [];

    for (const id of orderedIds) {
      const blk = byId.get(id);
      if (!blk) continue;
      if (blk.type === 'h1' || blk.type === 'h2' || blk.type === 'h3') {
        const level = blk.type === 'h1' ? 1 : blk.type === 'h2' ? 2 : 3;
        items.push({
          id: blk._id,
          level,
          text: (blk.properties.text ?? '').trim() || `Untitled H${level}`,
        });
      }
    }

    return items;
  }, [blocks]);

  return (
    <aside
      aria-label="Page outline"
      className="hidden w-56 shrink-0 xl:block"
    >
      <div className="sticky top-16 rounded-lg px-3 py-2">
        <div className="mb-2.5 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          <ListTree className="h-3.5 w-3.5" />
          On this page
        </div>

        {headings.length === 0 ? (
          <p className="text-xs leading-relaxed text-muted-foreground/60">
            Add H1, H2, or H3 headings to build a quick jump tree.
          </p>
        ) : (
          <nav className="relative space-y-0.5 border-l border-border/70">
            {headings.map((item) => {
              const isActive = item.id === activeBlockId;
              const indentClass =
                item.level === 1
                  ? 'pl-3 font-medium'
                  : item.level === 2
                    ? 'pl-6'
                    : 'pl-9 text-[11px]';

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onJumpToHeading(item.id)}
                  title={item.text}
                  className={cn(
                    '-ml-px flex w-full items-center gap-1.5 border-l-2 py-1 pr-2 text-left text-xs transition-colors',
                    indentClass,
                    isActive
                      ? 'border-foreground text-foreground'
                      : 'border-transparent text-muted-foreground hover:border-muted-foreground/60 hover:text-foreground'
                  )}
                >
                  <span className="truncate">{item.text}</span>
                </button>
              );
            })}
          </nav>
        )}
      </div>
    </aside>
  );
}
