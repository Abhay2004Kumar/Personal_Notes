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
  X,
} from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { Text } from '@/components/ui/text';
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
    icon: <Type size={18} color="#EBEBEB" />,
  },
  {
    type: 'h1',
    label: 'Heading 1',
    description: 'Large section heading',
    keywords: ['h1', 'heading1', 'title'],
    icon: <Heading1 size={18} color="#EBEBEB" />,
  },
  {
    type: 'h2',
    label: 'Heading 2',
    description: 'Medium section heading',
    keywords: ['h2', 'heading2', 'subtitle'],
    icon: <Heading2 size={18} color="#EBEBEB" />,
  },
  {
    type: 'h3',
    label: 'Heading 3',
    description: 'Small section heading',
    keywords: ['h3', 'heading3'],
    icon: <Heading3 size={18} color="#EBEBEB" />,
  },
  {
    type: 'bulleted_list',
    label: 'Bulleted List',
    description: 'Unordered bullet item',
    keywords: ['bullet', 'list', 'ul'],
    icon: <List size={18} color="#EBEBEB" />,
  },
  {
    type: 'numbered_list',
    label: 'Numbered List',
    description: 'Ordered list item',
    keywords: ['number', 'ordered', 'ol'],
    icon: <ListOrdered size={18} color="#EBEBEB" />,
  },
  {
    type: 'to_do',
    label: 'To-do List',
    description: 'Track tasks with checkboxes',
    keywords: ['todo', 'task', 'checkbox', 'check'],
    icon: <CheckSquare size={18} color="#EBEBEB" />,
  },
  {
    type: 'code',
    label: 'Code',
    description: 'Monospace code snippet',
    keywords: ['code', 'snippet', 'pre'],
    icon: <Code2 size={18} color="#EBEBEB" />,
  },
  {
    type: 'quote',
    label: 'Quote',
    description: 'Capture a callout or quote',
    keywords: ['quote', 'blockquote', 'callout'],
    icon: <Quote size={18} color="#EBEBEB" />,
  },
  {
    type: 'divider',
    label: 'Divider',
    description: 'Visual horizontal separator',
    keywords: ['divider', 'hr', 'line', 'separator'],
    icon: <Minus size={18} color="#EBEBEB" />,
  },
  {
    type: 'image',
    label: 'Image',
    description: 'Upload from gallery, camera, or URL',
    keywords: ['image', 'img', 'photo', 'picture', 'upload'],
    icon: <ImageIcon size={18} color="#EBEBEB" />,
  },
  {
    type: 'page',
    label: 'Sub-page',
    description: 'Create and link a nested page',
    keywords: ['page', 'subpage', 'link'],
    icon: <FilePlus2 size={18} color="#EBEBEB" />,
  },
];

interface SlashMenuModalProps {
  visible: boolean;
  initialQuery?: string;
  onClose: () => void;
  onSelect: (type: BlockType) => void;
}

export function SlashMenuModal({
  visible,
  initialQuery = '',
  onClose,
  onSelect,
}: SlashMenuModalProps) {
  const [filterQuery, setFilterQuery] = useState(initialQuery);

  const effectiveQuery = filterQuery || initialQuery;

  const filtered = useMemo(() => {
    const q = effectiveQuery.trim().toLowerCase();
    if (!q) return SLASH_COMMANDS;
    return SLASH_COMMANDS.filter(
      (cmd) =>
        cmd.label.toLowerCase().includes(q) ||
        cmd.type.toLowerCase().includes(q) ||
        cmd.keywords.some((kw) => kw.includes(q))
    );
  }, [effectiveQuery]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      supportedOrientations={['portrait', 'portrait-upside-down', 'landscape', 'landscape-left', 'landscape-right']}
      onRequestClose={() => {
        setFilterQuery('');
        onClose();
      }}
    >
      <View className="flex-1 justify-end bg-black/60">
        <Pressable
          className="flex-1"
          onPress={() => {
            setFilterQuery('');
            onClose();
          }}
        />
        <View className="max-h-[72%] rounded-t-2xl border-t border-border bg-card pb-6">
          <View className="flex-row items-center justify-between px-4 py-3.5">
            <Text className="text-sm font-semibold text-foreground">Insert Block</Text>
            <Pressable
              onPress={() => {
                setFilterQuery('');
                onClose();
              }}
              className="rounded-md p-1 active:bg-accent"
            >
              <X size={18} color="#9B9B9B" />
            </Pressable>
          </View>

          <View className="px-4 pb-3">
            <Input
              value={filterQuery}
              onChangeText={setFilterQuery}
              placeholder="Filter blocks (heading, todo, image, code...)"
              className="h-9 bg-background text-xs"
            />
          </View>

          <Separator />

          <ScrollView className="px-3 py-2" keyboardShouldPersistTaps="handled">
            {filtered.length === 0 ? (
              <Text className="px-3 py-6 text-center text-xs text-muted-foreground">
                No matching block types
              </Text>
            ) : (
              filtered.map((item) => (
                <Pressable
                  key={item.type}
                  onPress={() => {
                    setFilterQuery('');
                    onSelect(item.type);
                  }}
                  className="flex-row items-center gap-3 rounded-lg px-3 py-2.5 active:bg-accent"
                >
                  <View className="h-9 w-9 items-center justify-center rounded-md border border-border bg-background">
                    {item.icon}
                  </View>
                  <View className="flex-1">
                    <Text className="text-sm font-medium text-foreground">
                      {item.label}
                    </Text>
                    <Text className="text-xs text-muted-foreground">
                      {item.description}
                    </Text>
                  </View>
                </Pressable>
              ))
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
