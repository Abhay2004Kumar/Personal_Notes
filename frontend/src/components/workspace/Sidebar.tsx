'use client';

import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Copy,
  FilePlus2,
  LogOut,
  MoreHorizontal,
  PanelLeftClose,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import type { PageItem, SharedPageSummary, UserProfile } from '@/types/notion';

interface SidebarProps {
  user: UserProfile;
  pages: PageItem[];
  sharedPages: SharedPageSummary[];
  archivedPages: PageItem[];
  activePageId: string | null;
  activeSharedPageId: string | null;
  loading: boolean;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onSelectPage: (pageId: string) => void;
  onSelectSharedPage: (pageId: string) => void;
  onCreatePage: (parentPageId?: string | null) => Promise<void>;
  onArchivePage: (pageId: string) => Promise<void>;
  onRestorePage: (pageId: string) => Promise<void>;
  onPermanentDeletePage: (pageId: string) => Promise<void>;
  onLogout: () => void;
}

export function Sidebar({
  user,
  pages,
  sharedPages,
  archivedPages,
  activePageId,
  activeSharedPageId,
  loading,
  collapsed,
  onToggleCollapse,
  onSelectPage,
  onSelectSharedPage,
  onCreatePage,
  onArchivePage,
  onRestorePage,
  onPermanentDeletePage,
  onLogout,
}: SidebarProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [trashOpen, setTrashOpen] = useState(false);

  const normalizedSearch = searchQuery.trim().toLowerCase();

  const { rootPages, childrenByParent } = useMemo(() => {
    const activeIds = new Set(pages.map((p) => p._id));
    const map = new Map<string, PageItem[]>();
    const roots: PageItem[] = [];

    for (const page of pages) {
      if (page.parentPageId && activeIds.has(page.parentPageId)) {
        const list = map.get(page.parentPageId) ?? [];
        list.push(page);
        map.set(page.parentPageId, list);
      } else {
        roots.push(page);
      }
    }

    return { rootPages: roots, childrenByParent: map };
  }, [pages]);

  const filteredPages = useMemo(() => {
    if (!normalizedSearch) return null;
    return pages.filter((p) =>
      (p.title || 'Untitled').toLowerCase().includes(normalizedSearch)
    );
  }, [pages, normalizedSearch]);

  const toggleExpand = (pageId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(pageId)) next.delete(pageId);
      else next.add(pageId);
      return next;
    });
  };

  const handleCreateChild = async (parentId: string) => {
    setExpandedIds((prev) => new Set(prev).add(parentId));
    await onCreatePage(parentId);
  };

  if (collapsed) {
    return null;
  }

  const renderTree = (items: PageItem[], depth: number): React.ReactNode =>
    items.map((page) => {
      const childPages = childrenByParent.get(page._id) ?? [];
      const hasChildren = childPages.length > 0;
      const isExpanded = expandedIds.has(page._id);
      const isActive = page._id === activePageId;

      return (
        <div key={page._id}>
          <div
            className={cn(
              'group flex items-center gap-1 rounded-md py-1 pr-1 text-sm transition-colors',
              isActive
                ? 'bg-accent font-medium text-foreground'
                : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground'
            )}
            style={{ paddingLeft: `${depth * 14 + 6}px` }}
          >
            <button
              type="button"
              onClick={() => toggleExpand(page._id)}
              aria-label={isExpanded ? 'Collapse subpages' : 'Expand subpages'}
              className={cn(
                'flex h-5 w-5 shrink-0 items-center justify-center rounded hover:bg-white/10',
                !hasChildren && 'invisible'
              )}
            >
              {isExpanded ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => onSelectPage(page._id)}
              className="flex min-w-0 flex-1 items-center gap-1.5 py-0.5 text-left"
            >
              <span className="shrink-0 text-sm leading-none">
                {page.icon || '📄'}
              </span>
              <span className="truncate">{page.title || 'Untitled'}</span>
            </button>

            <div className="flex shrink-0 items-center opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={() => void handleCreateChild(page._id)}
                    aria-label="Add sub-page"
                    className="flex h-6 w-6 items-center justify-center rounded hover:bg-white/10"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="bottom">Add sub-page</TooltipContent>
              </Tooltip>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label="Page options"
                    className="flex h-6 w-6 items-center justify-center rounded hover:bg-white/10"
                  >
                    <MoreHorizontal className="h-3.5 w-3.5" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  <DropdownMenuItem onClick={() => void handleCreateChild(page._id)}>
                    <FilePlus2 className="h-4 w-4" />
                    New sub-page
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() => void onArchivePage(page._id)}
                    className="text-destructive focus:text-destructive"
                  >
                    <Trash2 className="h-4 w-4" />
                    Move to Trash
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>

          {hasChildren && isExpanded && (
            <div>{renderTree(childPages, depth + 1)}</div>
          )}
        </div>
      );
    });

  return (
    <aside className="flex h-screen w-64 shrink-0 flex-col border-r bg-[#202020]">
      {/* Workspace Header */}
      <div className="flex items-center justify-between px-3 py-2.5">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1.5 py-1 text-left transition-colors hover:bg-white/5"
            >
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-primary text-xs font-semibold text-primary-foreground">
                {user.name.slice(0, 1).toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold leading-tight text-foreground">
                  {user.name}&apos;s Notes
                </p>
                <p className="truncate text-[11px] text-muted-foreground">
                  {user.email}
                </p>
              </div>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-64">
            <DropdownMenuLabel className="font-normal">
              <div className="truncate font-medium text-foreground">{user.name}</div>
              <div className="truncate text-xs text-muted-foreground">{user.email}</div>
              <div className="mt-1 truncate font-mono text-[10px] text-muted-foreground">
                ID: {user._id}
              </div>
            </DropdownMenuLabel>
            <DropdownMenuItem
              onClick={() => void navigator.clipboard?.writeText(user._id)}
            >
              <Copy className="h-4 w-4" />
              Copy User ID
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={onLogout} className="text-destructive focus:text-destructive">
              <LogOut className="h-4 w-4" />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              onClick={onToggleCollapse}
              className="h-7 w-7 shrink-0 text-muted-foreground"
              aria-label="Collapse sidebar"
            >
              <PanelLeftClose className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="right">Collapse sidebar</TooltipContent>
        </Tooltip>
      </div>

      {/* Quick Search & New Page */}
      <div className="space-y-2 px-3 pb-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search pages..."
            className="h-8 bg-background/80 pl-8 pr-7 text-xs"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2 top-2 text-muted-foreground hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => void onCreatePage(null)}
          className="w-full justify-start gap-2 bg-background/80 text-xs font-medium"
        >
          <Plus className="h-3.5 w-3.5" />
          New Page
        </Button>
      </div>

      <Separator />

      {/* Page Tree */}
      <ScrollArea className="flex-1 px-2 py-2">
        <div className="mb-1 px-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          {filteredPages ? 'Search Results' : 'Pages'}
        </div>

        {loading ? (
          <div className="space-y-2 px-2 py-2">
            <Skeleton className="h-6 w-full" />
            <Skeleton className="h-6 w-4/5" />
            <Skeleton className="h-6 w-3/4" />
          </div>
        ) : filteredPages ? (
          filteredPages.length === 0 ? (
            <p className="px-2 py-3 text-xs text-muted-foreground">
              No matching pages found.
            </p>
          ) : (
            <div className="space-y-0.5">
              {filteredPages.map((page) => (
                <button
                  key={page._id}
                  type="button"
                  onClick={() => onSelectPage(page._id)}
                  className={cn(
                    'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors',
                    page._id === activePageId
                      ? 'bg-accent font-medium text-foreground'
                      : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground'
                  )}
                >
                  <span>{page.icon || '📄'}</span>
                  <span className="truncate">{page.title || 'Untitled'}</span>
                </button>
              ))}
            </div>
          )
        ) : rootPages.length === 0 ? (
          <p className="px-2 py-3 text-xs text-muted-foreground">
            No pages yet. Click &ldquo;New Page&rdquo; to start writing.
          </p>
        ) : (
          <div className="space-y-0.5">{renderTree(rootPages, 0)}</div>
        )}

        {!filteredPages && sharedPages.length > 0 && (
          <div className="mt-5">
            <div className="mb-1 flex items-center gap-1.5 px-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              <Users className="h-3 w-3" />
              Shared with me
            </div>
            <div className="space-y-0.5">
              {sharedPages.map((sp) => (
                <button
                  key={sp._id}
                  type="button"
                  onClick={() => onSelectSharedPage(sp._id)}
                  className={cn(
                    'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors',
                    sp._id === activeSharedPageId
                      ? 'bg-accent font-medium text-foreground'
                      : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground'
                  )}
                >
                  <span className="shrink-0">{sp.icon || '📄'}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{sp.title || 'Untitled'}</span>
                    {sp.owner && (
                      <span className="block truncate text-[10px] text-muted-foreground/75">
                        by {sp.owner.name} · View only
                      </span>
                    )}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </ScrollArea>

      <Separator />

      {/* Trash Toggle Dialog */}
      <div className="p-2">
        <Dialog open={trashOpen} onOpenChange={setTrashOpen}>
          <DialogTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className="w-full justify-between text-xs text-muted-foreground hover:text-foreground"
            >
              <span className="flex items-center gap-2">
                <Trash2 className="h-3.5 w-3.5" />
                Trash
              </span>
              {archivedPages.length > 0 && (
                <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] font-medium">
                  {archivedPages.length}
                </span>
              )}
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Trash</DialogTitle>
              <DialogDescription>
                Restore archived pages back to your workspace or delete them permanently.
              </DialogDescription>
            </DialogHeader>

            {archivedPages.length === 0 ? (
              <div className="py-8 text-center text-sm text-muted-foreground">
                Trash is empty.
              </div>
            ) : (
              <ScrollArea className="max-h-80 pr-2">
                <div className="space-y-2">
                  {archivedPages.map((archived) => (
                    <div
                      key={archived._id}
                      className="flex items-center justify-between gap-2 rounded-md border px-3 py-2"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSelectPage(archived._id);
                          setTrashOpen(false);
                        }}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left text-sm hover:underline"
                      >
                        <span>{archived.icon || '📄'}</span>
                        <span className="truncate">{archived.title || 'Untitled'}</span>
                      </button>
                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => void onRestorePage(archived._id)}
                          title="Restore page"
                          className="h-7 px-2 text-xs"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Restore
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => void onPermanentDeletePage(archived._id)}
                          title="Delete permanently"
                          className="h-7 px-2 text-xs text-destructive hover:text-destructive"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </ScrollArea>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </aside>
  );
}
