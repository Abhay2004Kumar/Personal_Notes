import { Check, FileText } from 'lucide-react-native';
import React, {
  forwardRef,
  memo,
  useCallback,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { FlatList, Platform, View, type ListRenderItemInfo } from 'react-native';
import { Separator } from '@/components/ui/separator';
import { Text } from '@/components/ui/text';
import { resolveMediaUrl } from '@/lib/api';
import { flattenBlocksWithDepth, type FlattenedBlockEntry } from '@/lib/blockTree';
import { cn } from '@/lib/utils';
import type { BlockItem } from '@/types/notion';
import { BlockImagePreview } from './BlockImagePreview';
import { ImageViewerModal, type GalleryImageItem } from './ImageViewerModal';

export interface ReadOnlyBlockListHandle {
  scrollToBlock: (blockId: string) => void;
}

interface ReadOnlyBlockListProps {
  blocks: BlockItem[];
  listHeader?: React.ReactElement | null;
}

interface ReadOnlyBlockRowProps {
  entry: FlattenedBlockEntry;
  onOpenImage: (blockId: string, aspectRatio: number | null) => void;
}

const ReadOnlyBlockRow = memo(function ReadOnlyBlockRow({
  entry,
  onOpenImage,
}: ReadOnlyBlockRowProps) {
  const { block, depth, numberedIndex } = entry;
  const text = block.properties.text ?? '';
  const indentMargin = Math.min(depth, 5) * 18;

  const handleOpenImage = useCallback(
    (aspectRatio: number | null) => {
      onOpenImage(block._id, aspectRatio);
    },
    [block._id, onOpenImage]
  );

  const renderBody = () => {
    switch (block.type) {
      case 'h1':
        return (
          <Text className="py-1 text-2xl font-bold leading-8 text-foreground">
            {text || 'Untitled'}
          </Text>
        );
      case 'h2':
        return (
          <Text className="py-1 text-xl font-semibold leading-7 text-foreground">
            {text || 'Untitled'}
          </Text>
        );
      case 'h3':
        return (
          <Text className="py-0.5 text-lg font-semibold leading-6 text-foreground">
            {text || 'Untitled'}
          </Text>
        );
      case 'bulleted_list':
        return (
          <View className="flex-row items-start gap-2 py-0.5">
            <Text className="pl-1 text-base text-foreground/80">•</Text>
            <Text className="flex-1 text-base leading-6 text-foreground">
              {text}
            </Text>
          </View>
        );
      case 'numbered_list':
        return (
          <View className="flex-row items-start gap-2 py-0.5">
            <Text className="min-w-[20px] text-right text-sm font-medium text-foreground/80">
              {numberedIndex}.
            </Text>
            <Text className="flex-1 text-base leading-6 text-foreground">
              {text}
            </Text>
          </View>
        );
      case 'to_do': {
        const checked = Boolean(block.properties.checked);
        return (
          <View className="flex-row items-start gap-2.5 py-0.5">
            <View
              className={cn(
                'mt-1 h-5 w-5 items-center justify-center rounded border',
                checked
                  ? 'border-primary bg-primary'
                  : 'border-muted-foreground bg-background'
              )}
            >
              {checked && <Check size={13} color="#191919" strokeWidth={3} />}
            </View>
            <Text
              className={cn(
                'flex-1 text-base leading-6',
                checked ? 'text-muted-foreground line-through' : 'text-foreground'
              )}
            >
              {text}
            </Text>
          </View>
        );
      }
      case 'quote':
        return (
          <View className="my-1 border-l-[3px] border-foreground/70 pl-3">
            <Text className="text-base italic leading-6 text-foreground/90">
              {text}
            </Text>
          </View>
        );
      case 'code':
        return (
          <View className="my-1.5 overflow-hidden rounded-lg border border-border bg-card">
            <View className="border-b border-border px-3 py-1.5">
              <Text className="font-mono text-xs text-muted-foreground">
                {block.properties.language || 'typescript'}
              </Text>
            </View>
            <Text selectable className="p-3 font-mono text-sm leading-5 text-foreground">
              {text}
            </Text>
          </View>
        );
      case 'divider':
        return (
          <View className="py-3">
            <Separator />
          </View>
        );
      case 'image': {
        if (!block.properties.url) return null;
        const widthPercent =
          typeof block.properties.width === 'number'
            ? Math.min(100, Math.max(25, block.properties.width))
            : 100;
        return (
          <View className="my-2 items-center rounded-xl border border-border bg-card p-2.5">
            <BlockImagePreview
              uri={resolveMediaUrl(block.properties.url)}
              widthPercent={widthPercent}
              caption={block.properties.caption}
              alt={block.properties.alt}
              onOpen={handleOpenImage}
            />
            {block.properties.caption ? (
              <Text className="mt-1.5 text-center text-xs text-muted-foreground">
                {block.properties.caption}
              </Text>
            ) : null}
          </View>
        );
      }
      case 'page':
        return (
          <View className="my-1 flex-row items-center gap-2 rounded-lg border border-border bg-card px-3 py-2">
            <FileText size={14} color="#9B9B9B" />
            <Text className="text-sm text-muted-foreground">
              {text || 'Sub-page (private to owner)'}
            </Text>
          </View>
        );
      default:
        return (
          <Text className="py-0.5 text-base leading-6 text-foreground">
            {text}
          </Text>
        );
    }
  };

  return (
    <View
      className="px-4 py-0.5"
      style={{
        marginLeft: indentMargin,
        borderLeftWidth: depth > 0 ? 1 : 0,
        borderLeftColor: '#333333',
        paddingLeft: depth > 0 ? 8 : 16,
      }}
    >
      {renderBody()}
    </View>
  );
});

export const ReadOnlyBlockList = forwardRef<
  ReadOnlyBlockListHandle,
  ReadOnlyBlockListProps
>(function ReadOnlyBlockList({ blocks, listHeader = null }, ref) {
  const flatListRef = useRef<FlatList<FlattenedBlockEntry> | null>(null);
  const flattened = useMemo(() => flattenBlocksWithDepth(blocks), [blocks]);
  const [viewerState, setViewerState] = useState<{
    blockId: string;
    aspectRatio: number | null;
  } | null>(null);

  useImperativeHandle(
    ref,
    () => ({
      scrollToBlock(blockId: string) {
        const idx = flattened.findIndex((entry) => entry.block._id === blockId);
        if (idx >= 0) {
          flatListRef.current?.scrollToIndex({
            index: idx,
            animated: true,
            viewPosition: 0.08,
          });
        }
      },
    }),
    [flattened]
  );

  const galleryImages = useMemo<GalleryImageItem[]>(() => {
    const items: GalleryImageItem[] = [];
    for (const { block } of flattened) {
      if (block.type === 'image' && block.properties.url) {
        items.push({
          id: block._id,
          uri: resolveMediaUrl(block.properties.url),
          caption: block.properties.caption,
          alt: block.properties.alt,
          aspectRatio:
            viewerState?.blockId === block._id ? viewerState.aspectRatio : undefined,
        });
      }
    }
    return items;
  }, [flattened, viewerState]);

  const initialViewerIndex = useMemo(() => {
    if (!viewerState) return 0;
    const idx = galleryImages.findIndex((img) => img.id === viewerState.blockId);
    return idx >= 0 ? idx : 0;
  }, [galleryImages, viewerState]);

  const handleOpenImage = useCallback(
    (blockId: string, aspectRatio: number | null) => {
      setViewerState({ blockId, aspectRatio });
    },
    []
  );

  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<FlattenedBlockEntry>) => (
      <ReadOnlyBlockRow entry={item} onOpenImage={handleOpenImage} />
    ),
    [handleOpenImage]
  );

  const keyExtractor = useCallback(
    (item: FlattenedBlockEntry) => item.block._id,
    []
  );

  return (
    <>
      <FlatList
        ref={flatListRef}
        data={flattened}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        ListHeaderComponent={listHeader ?? undefined}
        contentContainerStyle={{ paddingBottom: 64 }}
        initialNumToRender={14}
        maxToRenderPerBatch={10}
        windowSize={9}
        removeClippedSubviews={Platform.OS === 'android'}
        onScrollToIndexFailed={(info) => {
          flatListRef.current?.scrollToOffset({
            offset: info.averageItemLength * info.index,
            animated: true,
          });
          setTimeout(() => {
            flatListRef.current?.scrollToIndex({
              index: info.index,
              animated: true,
              viewPosition: 0.08,
            });
          }, 120);
        }}
      />

      <ImageViewerModal
        visible={Boolean(viewerState && galleryImages.length > 0)}
        images={galleryImages}
        initialIndex={initialViewerIndex}
        onClose={() => setViewerState(null)}
      />
    </>
  );
});
