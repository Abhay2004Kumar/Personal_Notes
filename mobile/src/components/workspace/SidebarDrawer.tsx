import {
  ChevronDown,
  ChevronRight,
  Link2,
  LogOut,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import type { PageItem, SharedPageSummary, UserProfile } from '@/types/notion';

interface SidebarDrawerProps {
  visible: boolean;
  user: UserProfile;
  pages: PageItem[];
  sharedPages: SharedPageSummary[];
  archivedPages: PageItem[];
  activePageId: string | null;
  activeSharedPageId: string | null;
  loading: boolean;
  onClose: () => void;
  onSelectPage: (pageId: string) => void;
  onSelectSharedPage: (pageId: string) => void;
  onOpenShareLink: (linkOrToken: string) => void;
  onCreatePage: (parentPageId?: string | null) => Promise<void>;
  onArchivePage: (pageId: string) => Promise<void>;
  onRestorePage: (pageId: string) => Promise<void>;
  onPermanentDeletePage: (pageId: string) => Promise<void>;
  onLogout: () => Promise<void>;
}

export function SidebarDrawer({
  visible,
  user,
  pages,
  sharedPages,
  archivedPages,
  activePageId,
  activeSharedPageId,
  loading,
  onClose,
  onSelectPage,
  onSelectSharedPage,
  onOpenShareLink,
  onCreatePage,
  onArchivePage,
  onRestorePage,
  onPermanentDeletePage,
  onLogout,
}: SidebarDrawerProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [showTrash, setShowTrash] = useState(false);
  const [showLinkInput, setShowLinkInput] = useState(false);
  const [linkInput, setLinkInput] = useState('');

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

  const handleSelect = (pageId: string) => {
    onSelectPage(pageId);
    onClose();
  };

  const renderTree = (items: PageItem[], depth: number): React.ReactNode =>
    items.map((page) => {
      const childPages = childrenByParent.get(page._id) ?? [];
      const hasChildren = childPages.length > 0;
      const isExpanded = expandedIds.has(page._id);
      const isActive = page._id === activePageId;

      return (
        <View key={page._id}>
          <View
            className={cn(
              'flex-row items-center rounded-lg py-1.5 pr-1.5',
              isActive ? 'bg-accent' : ''
            )}
            style={{ paddingLeft: depth * 14 + 6 }}
          >
            <Pressable
              onPress={() => toggleExpand(page._id)}
              className={cn(
                'h-7 w-7 items-center justify-center rounded',
                !hasChildren && 'opacity-0'
              )}
              disabled={!hasChildren}
            >
              {isExpanded ? (
                <ChevronDown size={15} color="#9B9B9B" />
              ) : (
                <ChevronRight size={15} color="#9B9B9B" />
              )}
            </Pressable>

            <Pressable
              onPress={() => handleSelect(page._id)}
              className="flex-1 flex-row items-center gap-2 py-1"
            >
              <Text className="text-base">{page.icon || '📄'}</Text>
              <Text
                numberOfLines={1}
                className={cn(
                  'flex-1 text-sm',
                  isActive ? 'font-semibold text-foreground' : 'text-muted-foreground'
                )}
              >
                {page.title || 'Untitled'}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                setExpandedIds((prev) => new Set(prev).add(page._id));
                void onCreatePage(page._id).then(() => onClose());
              }}
              accessibilityLabel="Add sub-page"
              className="h-7 w-7 items-center justify-center rounded active:bg-secondary"
            >
              <Plus size={15} color="#9B9B9B" />
            </Pressable>

            <Pressable
              onPress={() => void onArchivePage(page._id)}
              accessibilityLabel="Move to trash"
              className="h-7 w-7 items-center justify-center rounded active:bg-destructive/20"
            >
              <Trash2 size={14} color="#9B9B9B" />
            </Pressable>
          </View>

          {hasChildren && isExpanded && renderTree(childPages, depth + 1)}
        </View>
      );
    });

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      supportedOrientations={['portrait', 'portrait-upside-down', 'landscape', 'landscape-left', 'landscape-right']}
      onRequestClose={onClose}
    >
      <View className="flex-1 flex-row bg-black/60">
        <SafeAreaView className="h-full w-80 max-w-[85%] border-r border-border bg-card">
          {/* User Header */}
          <View className="flex-row items-center justify-between px-4 py-3">
            <View className="flex-1 flex-row items-center gap-2.5 pr-2">
              <View className="h-8 w-8 items-center justify-center rounded-md bg-primary">
                <Text className="text-sm font-bold text-primary-foreground">
                  {user.name.slice(0, 1).toUpperCase()}
                </Text>
              </View>
              <View className="flex-1">
                <Text numberOfLines={1} className="text-sm font-semibold text-foreground">
                  {user.name}&apos;s Notes
                </Text>
                <Text numberOfLines={1} className="text-[11px] text-muted-foreground">
                  {user.email}
                </Text>
                <Text selectable numberOfLines={1} className="font-mono text-[10px] text-muted-foreground/80">
                  ID: {user._id}
                </Text>
              </View>
            </View>

            <Pressable
              onPress={onClose}
              accessibilityLabel="Close drawer"
              className="h-8 w-8 items-center justify-center rounded-md active:bg-accent"
            >
              <X size={18} color="#9B9B9B" />
            </Pressable>
          </View>

          {/* Search & New Page */}
          <View className="gap-2.5 px-4 pb-3">
            <View className="relative justify-center">
              <View className="absolute left-3 z-10">
                <Search size={15} color="#9B9B9B" />
              </View>
              <Input
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Search pages..."
                className="h-9 bg-background pl-9 pr-8 text-xs"
              />
              {searchQuery.length > 0 && (
                <Pressable
                  onPress={() => setSearchQuery('')}
                  className="absolute right-2.5 p-1"
                >
                  <X size={14} color="#9B9B9B" />
                </Pressable>
              )}
            </View>

            <View className="flex-row gap-2">
              <Button
                variant="outline"
                size="sm"
                onPress={() => void onCreatePage(null).then(() => onClose())}
                className="flex-1 justify-start bg-background"
              >
                <Plus size={15} color="#EBEBEB" />
                <Text className="text-xs font-medium text-foreground">New Page</Text>
              </Button>
              <Button
                variant="outline"
                size="sm"
                onPress={() => setShowLinkInput((v) => !v)}
                className="bg-background px-2.5"
              >
                <Link2 size={14} color="#EBEBEB" />
                <Text className="text-xs text-foreground">Open Link</Text>
              </Button>
            </View>

            {showLinkInput && (
              <View className="flex-row items-center gap-1.5">
                <Input
                  value={linkInput}
                  onChangeText={setLinkInput}
                  placeholder="Paste share link or code..."
                  autoCapitalize="none"
                  autoCorrect={false}
                  className="h-9 flex-1 bg-background text-xs"
                />
                <Button
                  size="sm"
                  onPress={() => {
                    const trimmed = linkInput.trim();
                    if (!trimmed) return;
                    onOpenShareLink(trimmed);
                    setLinkInput('');
                    setShowLinkInput(false);
                    onClose();
                  }}
                >
                  <Text>Open</Text>
                </Button>
              </View>
            )}
          </View>

          <Separator />

          {/* Active Tree or Trash List */}
          <ScrollView className="flex-1 px-2.5 py-2.5">
            {showTrash ? (
              <View className="gap-2">
                <View className="flex-row items-center justify-between px-2">
                  <Text className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Trash ({archivedPages.length})
                  </Text>
                  <Pressable onPress={() => setShowTrash(false)}>
                    <Text className="text-xs text-ring">Back to Pages</Text>
                  </Pressable>
                </View>

                {archivedPages.length === 0 ? (
                  <Text className="px-2 py-4 text-xs text-muted-foreground">
                    Trash is empty.
                  </Text>
                ) : (
                  archivedPages.map((archived) => (
                    <View
                      key={archived._id}
                      className="flex-row items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2"
                    >
                      <Pressable
                        onPress={() => handleSelect(archived._id)}
                        className="flex-1 flex-row items-center gap-2"
                      >
                        <Text>{archived.icon || '📄'}</Text>
                        <Text numberOfLines={1} className="flex-1 text-xs text-foreground">
                          {archived.title || 'Untitled'}
                        </Text>
                      </Pressable>

                      <Pressable
                        onPress={() => void onRestorePage(archived._id)}
                        accessibilityLabel="Restore page"
                        className="rounded p-1.5 active:bg-accent"
                      >
                        <RotateCcw size={15} color="#EBEBEB" />
                      </Pressable>
                      <Pressable
                        onPress={() => void onPermanentDeletePage(archived._id)}
                        accessibilityLabel="Delete permanently"
                        className="rounded p-1.5 active:bg-destructive/20"
                      >
                        <Trash2 size={15} color="#E04F4F" />
                      </Pressable>
                    </View>
                  ))
                )}
              </View>
            ) : loading ? (
              <View className="gap-2 px-2 py-2">
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-4/5" />
                <Skeleton className="h-8 w-3/4" />
              </View>
            ) : filteredPages ? (
              filteredPages.length === 0 ? (
                <Text className="px-2 py-3 text-xs text-muted-foreground">
                  No matching pages found.
                </Text>
              ) : (
                filteredPages.map((p) => (
                  <Pressable
                    key={p._id}
                    onPress={() => handleSelect(p._id)}
                    className={cn(
                      'flex-row items-center gap-2 rounded-lg px-3 py-2',
                      p._id === activePageId ? 'bg-accent' : ''
                    )}
                  >
                    <Text>{p.icon || '📄'}</Text>
                    <Text numberOfLines={1} className="flex-1 text-sm text-foreground">
                      {p.title || 'Untitled'}
                    </Text>
                  </Pressable>
                ))
              )
            ) : rootPages.length === 0 ? (
              <Text className="px-2 py-3 text-xs text-muted-foreground">
                No pages yet. Tap &ldquo;New Page&rdquo; to begin.
              </Text>
            ) : (
              <>
                {renderTree(rootPages, 0)}

                {sharedPages.length > 0 && (
                  <View className="mt-5">
                    <View className="mb-1.5 flex-row items-center gap-1.5 px-2">
                      <Users size={13} color="#9B9B9B" />
                      <Text className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Shared with me
                      </Text>
                    </View>
                    {sharedPages.map((sp) => (
                      <Pressable
                        key={sp._id}
                        onPress={() => {
                          onSelectSharedPage(sp._id);
                          onClose();
                        }}
                        className={cn(
                          'flex-row items-center gap-2 rounded-lg px-3 py-2',
                          sp._id === activeSharedPageId ? 'bg-accent' : ''
                        )}
                      >
                        <Text className="text-base">{sp.icon || '📄'}</Text>
                        <View className="flex-1">
                          <Text numberOfLines={1} className="text-sm text-foreground">
                            {sp.title || 'Untitled'}
                          </Text>
                          {sp.owner && (
                            <Text numberOfLines={1} className="text-[10px] text-muted-foreground">
                              by {sp.owner.name} · View only
                            </Text>
                          )}
                        </View>
                      </Pressable>
                    ))}
                  </View>
                )}
              </>
            )}
          </ScrollView>

          <Separator />

          {/* Footer: Trash Toggle & Sign Out */}
          <View className="flex-row items-center justify-between px-3 py-2.5">
            <Pressable
              onPress={() => setShowTrash((v) => !v)}
              className="flex-row items-center gap-2 rounded-md px-2.5 py-2 active:bg-accent"
            >
              <Trash2 size={15} color="#9B9B9B" />
              <Text className="text-xs font-medium text-muted-foreground">
                {showTrash ? 'Active Pages' : 'Trash'}
              </Text>
              {archivedPages.length > 0 && (
                <Badge variant="secondary">
                  <Text>{archivedPages.length}</Text>
                </Badge>
              )}
            </Pressable>

            <Pressable
              onPress={() => void onLogout()}
              className="flex-row items-center gap-1.5 rounded-md px-2.5 py-2 active:bg-destructive/20"
            >
              <LogOut size={15} color="#E04F4F" />
              <Text className="text-xs font-medium text-destructive">Sign Out</Text>
            </Pressable>
          </View>
        </SafeAreaView>

        <Pressable className="flex-1" onPress={onClose} />
      </View>
    </Modal>
  );
}
