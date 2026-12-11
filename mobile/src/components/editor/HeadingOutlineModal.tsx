import { ListTree, X } from 'lucide-react-native';
import React, { useMemo } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Separator } from '@/components/ui/separator';
import { Text } from '@/components/ui/text';
import { flattenBlocksWithDepth } from '@/lib/blockTree';
import { cn } from '@/lib/utils';
import type { BlockItem } from '@/types/notion';

interface HeadingOutlineItem {
  id: string;
  level: 1 | 2 | 3;
  text: string;
}

interface HeadingOutlineModalProps {
  visible: boolean;
  blocks: BlockItem[];
  activeBlockId: string | null;
  onClose: () => void;
  onJumpToHeading: (blockId: string) => void;
}

export function HeadingOutlineModal({
  visible,
  blocks,
  activeBlockId,
  onClose,
  onJumpToHeading,
}: HeadingOutlineModalProps) {
  const headings = useMemo<HeadingOutlineItem[]>(() => {
    const flattened = flattenBlocksWithDepth(blocks);
    const items: HeadingOutlineItem[] = [];

    for (const { block } of flattened) {
      if (block.type === 'h1' || block.type === 'h2' || block.type === 'h3') {
        const level = block.type === 'h1' ? 1 : block.type === 'h2' ? 2 : 3;
        items.push({
          id: block._id,
          level,
          text: (block.properties.text ?? '').trim() || `Untitled H${level}`,
        });
      }
    }

    return items;
  }, [blocks]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      supportedOrientations={['portrait', 'portrait-upside-down', 'landscape', 'landscape-left', 'landscape-right']}
      onRequestClose={onClose}
    >
      <View className="flex-1 flex-row bg-black/60">
        <Pressable className="flex-1" onPress={onClose} />

        <SafeAreaView className="h-full w-72 max-w-[82%] border-l border-border bg-card">
          <View className="flex-row items-center justify-between px-4 py-3.5">
            <View className="flex-row items-center gap-2">
              <ListTree size={16} color="#9B9B9B" />
              <Text className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                On this page
              </Text>
            </View>
            <Pressable
              onPress={onClose}
              className="h-7 w-7 items-center justify-center rounded active:bg-accent"
            >
              <X size={16} color="#9B9B9B" />
            </Pressable>
          </View>

          <Separator />

          <ScrollView className="flex-1 px-3 py-3">
            {headings.length === 0 ? (
              <Text className="px-2 py-4 text-xs leading-relaxed text-muted-foreground">
                Add Heading 1, 2, or 3 blocks to jump quickly through your note.
              </Text>
            ) : (
              <View className="border-l border-border">
                {headings.map((item) => {
                  const isActive = item.id === activeBlockId;
                  const paddingLeft =
                    item.level === 1 ? 12 : item.level === 2 ? 24 : 36;

                  return (
                    <Pressable
                      key={item.id}
                      onPress={() => {
                        onJumpToHeading(item.id);
                        onClose();
                      }}
                      className={cn(
                        'border-l-2 py-2 pr-2 active:bg-accent',
                        isActive ? 'border-foreground' : 'border-transparent'
                      )}
                      style={{ paddingLeft, marginLeft: -1 }}
                    >
                      <Text
                        numberOfLines={2}
                        className={cn(
                          'text-xs',
                          item.level === 1 && 'font-semibold',
                          isActive ? 'text-foreground' : 'text-muted-foreground'
                        )}
                      >
                        {item.text}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  );
}
