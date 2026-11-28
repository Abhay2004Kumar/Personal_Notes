import {
  ArrowDown,
  ArrowUp,
  ImagePlus,
  Indent,
  Outdent,
  Plus,
  Slash,
  Trash2,
} from 'lucide-react-native';
import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/ui/text';

interface EditorToolbarProps {
  hasFocusedBlock: boolean;
  onOpenSlashMenu: () => void;
  onIndent: () => void;
  onOutdent: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onInsertImage: () => void;
  onAddSibling: () => void;
  onDeleteFocused: () => void;
}

export function EditorToolbar({
  hasFocusedBlock,
  onOpenSlashMenu,
  onIndent,
  onOutdent,
  onMoveUp,
  onMoveDown,
  onInsertImage,
  onAddSibling,
  onDeleteFocused,
}: EditorToolbarProps) {
  return (
    <View className="border-t border-border bg-card">
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="always"
        contentContainerClassName="flex-row items-center gap-1.5 px-3 py-2"
      >
        <Pressable
          onPress={onOpenSlashMenu}
          className="flex-row items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1.5 active:bg-accent"
        >
          <Slash size={14} color="#EBEBEB" />
          <Text className="text-xs font-medium text-foreground">Block</Text>
        </Pressable>

        <Pressable
          onPress={onInsertImage}
          className="flex-row items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1.5 active:bg-accent"
        >
          <ImagePlus size={14} color="#EBEBEB" />
          <Text className="text-xs font-medium text-foreground">Image</Text>
        </Pressable>

        <Pressable
          onPress={onAddSibling}
          className="flex-row items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1.5 active:bg-accent"
        >
          <Plus size={14} color="#EBEBEB" />
          <Text className="text-xs font-medium text-foreground">New</Text>
        </Pressable>

        {hasFocusedBlock && (
          <>
            <Pressable
              onPress={onOutdent}
              accessibilityLabel="Outdent block"
              className="rounded-md border border-border bg-background p-2 active:bg-accent"
            >
              <Outdent size={15} color="#EBEBEB" />
            </Pressable>
            <Pressable
              onPress={onIndent}
              accessibilityLabel="Indent block"
              className="rounded-md border border-border bg-background p-2 active:bg-accent"
            >
              <Indent size={15} color="#EBEBEB" />
            </Pressable>
            <Pressable
              onPress={onMoveUp}
              accessibilityLabel="Move block up"
              className="rounded-md border border-border bg-background p-2 active:bg-accent"
            >
              <ArrowUp size={15} color="#EBEBEB" />
            </Pressable>
            <Pressable
              onPress={onMoveDown}
              accessibilityLabel="Move block down"
              className="rounded-md border border-border bg-background p-2 active:bg-accent"
            >
              <ArrowDown size={15} color="#EBEBEB" />
            </Pressable>
            <Pressable
              onPress={onDeleteFocused}
              accessibilityLabel="Delete block"
              className="rounded-md border border-destructive/40 bg-destructive/15 p-2 active:bg-destructive/30"
            >
              <Trash2 size={15} color="#E04F4F" />
            </Pressable>
          </>
        )}
      </ScrollView>
    </View>
  );
}
