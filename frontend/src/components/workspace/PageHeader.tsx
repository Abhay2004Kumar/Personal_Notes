'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronRight,
  FilePlus2,
  ImagePlus,
  ListTree,
  Loader2,
  MoreHorizontal,
  PanelLeftOpen,
  RotateCcw,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { resolveMediaUrl } from '@/lib/api';
import type { PageItem, SyncStatus } from '@/types/notion';

const PRESET_ICONS = [
  '📄', '📝', '🚀', '💡', '📚', '✅', '🧠', '🎯',
  '🗂️', '🛠️', '🧪', '🎨', '📌', '⚡', '🌱', '🔒',
];

interface PageHeaderProps {
  page: PageItem;
  allPages: PageItem[];
  sidebarCollapsed: boolean;
  showOutline: boolean;
  syncStatus: SyncStatus;
  syncError: string | null;
  lastSavedAt: string | null;
  onExpandSidebar: () => void;
  onToggleOutline: () => void;
  onOpenShare: () => void;
  onSelectPage: (pageId: string) => void;
  onUpdatePage: (
    updates: Partial<Pick<PageItem, 'title' | 'icon' | 'coverUrl' | 'isArchived'>>
  ) => void;
  onCreateSubpage: () => Promise<void>;
  onArchivePage: () => Promise<void>;
  onRestorePage: () => Promise<void>;
  onRetrySync: () => void;
  onUploadCoverImage: (file: File) => Promise<void>;
}

export function PageHeader({
  page,
  allPages,
  sidebarCollapsed,
  showOutline,
  syncStatus,
  syncError,
  lastSavedAt,
  onExpandSidebar,
  onToggleOutline,
  onOpenShare,
  onSelectPage,
  onUpdatePage,
  onCreateSubpage,
  onArchivePage,
  onRestorePage,
  onRetrySync,
  onUploadCoverImage,
}: PageHeaderProps) {
  const [iconMenuOpen, setIconMenuOpen] = useState(false);
  const [customIcon, setCustomIcon] = useState('');
  const [uploadingCover, setUploadingCover] = useState(false);

  const breadcrumbs = useMemo(() => {
    const byId = new Map(allPages.map((p) => [p._id, p]));
    const trail: PageItem[] = [];
    const visited = new Set<string>();
    let current: PageItem | undefined = page;

    while (current && !visited.has(current._id)) {
      visited.add(current._id);
      trail.unshift(current);
      current = current.parentPageId ? byId.get(current.parentPageId) : undefined;
    }

    return trail;
  }, [allPages, page]);

  const childPages = useMemo(
    () => allPages.filter((p) => p.parentPageId === page._id && !p.isArchived),
    [allPages, page._id]
  );

  const handleCoverFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingCover(true);
    try {
      await onUploadCoverImage(file);
    } finally {
      setUploadingCover(false);
      e.target.value = '';
    }
  };

  return (
    <div className="w-full">
      {/* Sticky Top Bar */}
      <header className="sticky top-0 z-20 flex h-12 items-center justify-between border-b bg-background/90 px-4 backdrop-blur-sm">
        <div className="flex min-w-0 items-center gap-2">
          {sidebarCollapsed && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={onExpandSidebar}
                  className="h-8 w-8 shrink-0"
                  aria-label="Expand sidebar"
                >
                  <PanelLeftOpen className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom">Open sidebar</TooltipContent>
            </Tooltip>
          )}

          {/* Breadcrumb trail */}
          <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1 text-sm">
            {breadcrumbs.map((crumb, idx) => {
              const isLast = idx === breadcrumbs.length - 1;
              return (
                <React.Fragment key={crumb._id}>
                  {idx > 0 && (
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  )}
                  <button
                    type="button"
                    onClick={() => onSelectPage(crumb._id)}
                    className={`flex max-w-[160px] items-center gap-1 truncate rounded px-1.5 py-0.5 transition-colors hover:bg-accent ${
                      isLast ? 'font-medium text-foreground' : 'text-muted-foreground'
                    }`}
                  >
                    <span className="shrink-0">{crumb.icon || '📄'}</span>
                    <span className="truncate">{crumb.title || 'Untitled'}</span>
                  </button>
                </React.Fragment>
              );
            })}
          </nav>
        </div>

        {/* Save Status & Page Actions */}
        <div className="flex shrink-0 items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            {syncStatus === 'saving' && (
              <span className="flex items-center gap-1.5 text-amber-400">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Saving...
              </span>
            )}
            {syncStatus === 'saved' && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="flex items-center gap-1 text-emerald-400">
                    <Check className="h-3.5 w-3.5" />
                    Saved
                  </span>
                </TooltipTrigger>
                <TooltipContent side="bottom">
                  {lastSavedAt
                    ? `Synced to MongoDB at ${new Date(lastSavedAt).toLocaleTimeString()}`
                    : 'All changes saved'}
                </TooltipContent>
              </Tooltip>
            )}
            {syncStatus === 'error' && (
              <button
                type="button"
                onClick={onRetrySync}
                className="flex items-center gap-1 rounded bg-destructive/15 px-2 py-0.5 text-destructive hover:bg-destructive/25"
                title={syncError || 'Sync failed'}
              >
                <AlertCircle className="h-3.5 w-3.5" />
                Error · Retry
              </button>
            )}
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={onOpenShare}
            className="h-7 gap-1.5 px-2.5 text-xs"
          >
            <Share2 className="h-3.5 w-3.5" />
            Share
          </Button>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant={showOutline ? 'secondary' : 'ghost'}
                size="icon"
                onClick={onToggleOutline}
                className="hidden h-8 w-8 xl:inline-flex"
                aria-label="Toggle heading outline"
              >
                <ListTree className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">
              {showOutline ? 'Hide page outline' : 'Show page outline'}
            </TooltipContent>
          </Tooltip>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Page actions">
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => void onCreateSubpage()}>
                <FilePlus2 className="h-4 w-4" />
                Add sub-page
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {page.isArchived ? (
                <DropdownMenuItem onClick={() => void onRestorePage()}>
                  <RotateCcw className="h-4 w-4" />
                  Restore from Trash
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem
                  onClick={() => void onArchivePage()}
                  className="text-destructive focus:text-destructive"
                >
                  <Trash2 className="h-4 w-4" />
                  Move to Trash
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      {/* Archived Banner */}
      {page.isArchived && (
        <div className="flex items-center justify-between border-b border-amber-800/60 bg-amber-950/40 px-6 py-2 text-xs text-amber-200">
          <span>This page is in Trash. Restore it to keep it in your active sidebar.</span>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void onRestorePage()}
            className="h-7 border-amber-700/60 bg-amber-950/60 text-xs text-amber-100 hover:bg-amber-900/60"
          >
            <RotateCcw className="h-3 w-3" />
            Restore page
          </Button>
        </div>
      )}

      {/* Optional Cover Banner */}
      {page.coverUrl && (
        <div className="group relative h-44 w-full overflow-hidden border-b bg-muted">
          <img
            src={resolveMediaUrl(page.coverUrl)}
            alt="Page cover"
            className="h-full w-full object-cover"
          />
          <div className="absolute right-4 top-3 flex gap-2 opacity-0 transition-opacity group-hover:opacity-100">
            <label className="cursor-pointer rounded-md bg-background/90 px-2.5 py-1 text-xs font-medium shadow-sm hover:bg-background">
              Change cover
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                onChange={(e) => void handleCoverFile(e)}
              />
            </label>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => onUpdatePage({ coverUrl: null })}
              className="h-6 px-2 text-xs shadow-sm"
            >
              <X className="h-3 w-3" />
              Remove
            </Button>
          </div>
        </div>
      )}

      {/* Title & Icon Area */}
      <div className="mx-auto flex w-full max-w-6xl justify-center gap-8 px-6 pt-10 pb-4">
        <div className="min-w-0 flex-1 max-w-3xl">
        <div className="group mb-2 flex items-center gap-3 text-xs text-muted-foreground opacity-0 transition-opacity hover:opacity-100 focus-within:opacity-100">
          {!page.coverUrl && (
            <label className="flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 hover:bg-accent hover:text-foreground">
              <ImagePlus className="h-3.5 w-3.5" />
              {uploadingCover ? 'Uploading cover...' : 'Add cover'}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                disabled={uploadingCover}
                onChange={(e) => void handleCoverFile(e)}
              />
            </label>
          )}
          <button
            type="button"
            onClick={() => void onCreateSubpage()}
            className="flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-accent hover:text-foreground"
          >
            <FilePlus2 className="h-3.5 w-3.5" />
            Add sub-page
          </button>
        </div>

        <div className="flex items-start gap-3">
          <DropdownMenu open={iconMenuOpen} onOpenChange={setIconMenuOpen}>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="Change page icon"
                className="mt-0.5 flex h-12 w-12 shrink-0 items-center justify-center rounded-lg text-4xl transition-colors hover:bg-accent"
              >
                {page.icon || '📄'}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-64 p-2">
              <div className="mb-2 grid grid-cols-8 gap-1">
                {PRESET_ICONS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => {
                      onUpdatePage({ icon: emoji });
                      setIconMenuOpen(false);
                    }}
                    className="flex h-7 w-7 items-center justify-center rounded text-lg hover:bg-accent"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
              <div className="flex gap-1.5">
                <Input
                  value={customIcon}
                  onChange={(e) => setCustomIcon(e.target.value)}
                  placeholder="Custom emoji..."
                  className="h-7 text-xs"
                />
                <Button
                  size="sm"
                  variant="secondary"
                  className="h-7 px-2 text-xs"
                  onClick={() => {
                    if (customIcon.trim()) {
                      onUpdatePage({ icon: customIcon.trim().slice(0, 8) });
                      setCustomIcon('');
                      setIconMenuOpen(false);
                    }
                  }}
                >
                  Set
                </Button>
              </div>
            </DropdownMenuContent>
          </DropdownMenu>

          <input
            value={page.title}
            onChange={(e) => onUpdatePage({ title: e.target.value })}
            placeholder="Untitled"
            aria-label="Page title"
            className="w-full bg-transparent text-4xl font-bold tracking-tight text-foreground placeholder:text-muted-foreground/40 focus:outline-none"
          />
        </div>

        {/* Sub-pages quick links */}
        {childPages.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-1.5">
            {childPages.map((child) => (
              <button
                key={child._id}
                type="button"
                onClick={() => onSelectPage(child._id)}
                className="inline-flex items-center gap-1.5 rounded-md border bg-secondary/50 px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-secondary"
              >
                <span>{child.icon || '📄'}</span>
                <span className="max-w-[180px] truncate">{child.title || 'Untitled'}</span>
              </button>
            ))}
          </div>
        )}
        </div>
        {showOutline && <div className="hidden w-56 shrink-0 xl:block" aria-hidden="true" />}
      </div>
    </div>
  );
}
