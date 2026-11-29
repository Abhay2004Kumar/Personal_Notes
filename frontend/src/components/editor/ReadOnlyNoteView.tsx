'use client';

import React, { useMemo, useState } from 'react';
import { Check, Copy, Eye, FileText } from 'lucide-react';
import { HeadingOutline } from '@/components/editor/HeadingOutline';
import { resolveMediaUrl } from '@/lib/api';
import { buildBlockTree, getNumberedListIndex } from '@/lib/blockTree';
import { cn } from '@/lib/utils';
import type { BlockItem, ShareRecipient } from '@/types/notion';

interface ReadOnlyNoteViewProps {
  page: {
    _id: string;
    title: string;
    icon: string | null;
    coverUrl: string | null;
  };
  blocks: BlockItem[];
  owner: ShareRecipient | null;
  showOutline?: boolean;
}

export function ReadOnlyNoteView({
  page,
  blocks,
  owner,
  showOutline = true,
}: ReadOnlyNoteViewProps) {
  const [activeHeadingId, setActiveHeadingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const tree = useMemo(() => buildBlockTree(blocks), [blocks]);

  const handleJumpToHeading = (blockId: string) => {
    setActiveHeadingId(blockId);
    const el = document.querySelector(`[data-block-id="${CSS.escape(blockId)}"]`);
    if (el instanceof HTMLElement) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const renderBlock = (block: BlockItem, numberedIndex: number): React.ReactNode => {
    const childIds = tree.childrenByParent.get(block._id) ?? [];
    const text = block.properties.text ?? '';

    const renderBody = () => {
      switch (block.type) {
        case 'h1':
          return (
            <h1 className="py-1 text-3xl font-bold tracking-tight text-foreground">
              {text || <span className="text-muted-foreground/40">Untitled</span>}
            </h1>
          );
        case 'h2':
          return (
            <h2 className="py-1 text-2xl font-semibold tracking-tight text-foreground">
              {text || <span className="text-muted-foreground/40">Untitled</span>}
            </h2>
          );
        case 'h3':
          return (
            <h3 className="py-0.5 text-xl font-semibold text-foreground">
              {text || <span className="text-muted-foreground/40">Untitled</span>}
            </h3>
          );
        case 'bulleted_list':
          return (
            <div className="flex items-start gap-2 py-0.5 text-base leading-relaxed">
              <span className="mt-1 pl-1 text-foreground/75">•</span>
              <p className="whitespace-pre-wrap">{text}</p>
            </div>
          );
        case 'numbered_list':
          return (
            <div className="flex items-start gap-2 py-0.5 text-base leading-relaxed">
              <span className="min-w-[1.25rem] text-right text-sm font-medium text-foreground/75">
                {numberedIndex}.
              </span>
              <p className="whitespace-pre-wrap">{text}</p>
            </div>
          );
        case 'to_do': {
          const checked = Boolean(block.properties.checked);
          return (
            <div className="flex items-start gap-2.5 py-0.5">
              <span
                className={cn(
                  'mt-1.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border',
                  checked
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-muted-foreground/50 bg-background'
                )}
              >
                {checked && <Check className="h-3 w-3 stroke-[3]" />}
              </span>
              <p
                className={cn(
                  'whitespace-pre-wrap text-base leading-relaxed',
                  checked && 'line-through text-muted-foreground'
                )}
              >
                {text}
              </p>
            </div>
          );
        }
        case 'quote':
          return (
            <blockquote className="my-1 border-l-[3px] border-foreground/70 pl-3.5 text-base italic leading-relaxed text-foreground/90 whitespace-pre-wrap">
              {text}
            </blockquote>
          );
        case 'code': {
          const language = block.properties.language || 'typescript';
          return (
            <div className="my-1.5 overflow-hidden rounded-lg border bg-[#202020]">
              <div className="flex items-center justify-between border-b px-3 py-1.5 text-xs text-muted-foreground">
                <span className="font-mono">{language}</span>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(text);
                    setCopiedId(block._id);
                    setTimeout(() => setCopiedId(null), 1500);
                  }}
                  className="flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-white/10 hover:text-foreground"
                >
                  {copiedId === block._id ? (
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
              <pre className="overflow-x-auto p-3 font-mono text-sm leading-relaxed text-foreground">
                <code>{text}</code>
              </pre>
            </div>
          );
        }
        case 'divider':
          return <hr className="my-3 border-border" />;
        case 'image': {
          const widthPercent =
            typeof block.properties.width === 'number'
              ? Math.min(100, Math.max(25, block.properties.width))
              : 100;
          if (!block.properties.url) return null;
          return (
            <figure className="my-2 flex flex-col items-center rounded-lg border bg-secondary/20 p-2">
              <div style={{ width: `${widthPercent}%` }}>
                <img
                  src={resolveMediaUrl(block.properties.url)}
                  alt={block.properties.alt || block.properties.caption || 'Shared image'}
                  className="h-auto w-full rounded-md object-contain"
                />
              </div>
              {block.properties.caption && (
                <figcaption className="mt-1.5 text-center text-xs text-muted-foreground">
                  {block.properties.caption}
                </figcaption>
              )}
            </figure>
          );
        }
        case 'page':
          return (
            <div className="my-1 flex items-center gap-2 rounded-md border bg-secondary/40 px-3 py-2 text-sm text-muted-foreground">
              <FileText className="h-4 w-4" />
              <span>{text || 'Sub-page (private to owner)'}</span>
            </div>
          );
        default:
          return text ? (
            <p className="whitespace-pre-wrap py-0.5 text-base leading-relaxed">
              {text}
            </p>
          ) : (
            <div className="h-5" />
          );
      }
    };

    return (
      <div key={block._id} data-block-id={block._id}>
        {renderBody()}
        {childIds.length > 0 && (
          <div className="ml-6 border-l border-border/70 pl-3">
            {childIds.map((childId) => {
              const child = tree.byId.get(childId);
              if (!child) return null;
              return renderBlock(child, getNumberedListIndex(blocks, child._id));
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="w-full">
      {page.coverUrl && (
        <div className="h-44 w-full overflow-hidden border-b bg-muted">
          <img
            src={resolveMediaUrl(page.coverUrl)}
            alt="Page cover"
            className="h-full w-full object-cover"
          />
        </div>
      )}

      <div className="mx-auto flex w-full max-w-6xl justify-center gap-8 px-6 pt-10 pb-4">
        <div className="min-w-0 flex-1 max-w-3xl">
          <div className="mb-3 inline-flex items-center gap-1.5 rounded-full border bg-secondary/60 px-2.5 py-1 text-xs text-muted-foreground">
            <Eye className="h-3.5 w-3.5" />
            <span>
              View only
              {owner ? ` · Shared by ${owner.name} (${owner.email})` : ''}
            </span>
          </div>

          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-12 w-12 shrink-0 items-center justify-center rounded-lg text-4xl">
              {page.icon || '📄'}
            </span>
            <h1 className="text-4xl font-bold tracking-tight text-foreground">
              {page.title || 'Untitled'}
            </h1>
          </div>
        </div>
        {showOutline && <div className="hidden w-56 shrink-0 xl:block" aria-hidden="true" />}
      </div>

      <div className="mx-auto flex w-full max-w-6xl justify-center gap-8 px-6 pb-28">
        <div className="min-w-0 flex-1 max-w-3xl space-y-0.5">
          {tree.rootIds.map((rootId) => {
            const blk = tree.byId.get(rootId);
            if (!blk) return null;
            return renderBlock(blk, getNumberedListIndex(blocks, blk._id));
          })}
        </div>

        {showOutline && (
          <HeadingOutline
            blocks={blocks}
            activeBlockId={activeHeadingId}
            onJumpToHeading={handleJumpToHeading}
          />
        )}
      </div>
    </div>
  );
}
