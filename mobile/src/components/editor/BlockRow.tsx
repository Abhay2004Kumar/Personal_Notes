import { Check, Copy, FileText, MoreVertical } from 'lucide-react-native';
import React, { useState } from 'react';
import {
  Pressable,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { Separator } from '@/components/ui/separator';
import { Text } from '@/components/ui/text';
import type { LocalImageAsset } from '@/lib/api';
import { cn } from '@/lib/utils';
import type { BlockItem, BlockProperties, PageItem } from '@/types/notion';
import { ImageBlockCard, type UploadedImagePayload } from './ImageBlockCard';

export type BlockTextInputRef = React.ComponentRef<typeof TextInput>;

interface BlockRowProps {
  block: BlockItem;
  depth: number;
  numberedIndex: number;
  isFocused: boolean;
  allPages: PageItem[];
  registerInputRef: (blockId: string, ref: BlockTextInputRef | null) => void;
  onLayoutBlock: (blockId: string, y: number) => void;
  onFocusBlock: (blockId: string) => void;
  onTextChange: (blockId: string, nextText: string) => void;
  onEnterKey: (blockId: string) => void;
  onBackspaceEmpty: (blockId: string) => void;
  onUpdateProperties: (
    blockId: string,
    updates: Partial<BlockProperties>,
    immediate?: boolean
  ) => void;
  onUploadImageAsset: (asset: LocalImageAsset) => Promise<UploadedImagePayload>;
  onDeleteBlock: (blockId: string) => void;
  onOpenBlockActions: (blockId: string) => void;
  onSelectPage: (pageId: string) => void;
  onOpenImage?: (blockId: string, aspectRatio: number | null) => void;
}

export function BlockRow({
  block,
  depth,
  numberedIndex,
  isFocused,
  allPages,
  registerInputRef,
  onLayoutBlock,
  onFocusBlock,
  onTextChange,
  onEnterKey,
  onBackspaceEmpty,
  onUpdateProperties,
  onUploadImageAsset,
  onDeleteBlock,
  onOpenBlockActions,
  onSelectPage,
  onOpenImage,
}: BlockRowProps) {
  const [copiedCode, setCopiedCode] = useState(false);

  const indentMargin = Math.min(depth, 5) * 18;
  const currentText = block.properties.text ?? '';

  const handleChangeText = (value: string) => {
    // On Android soft keyboards, pressing Enter in a single-block multiline TextInput
    // appends "\n". Convert single trailing newline into a sibling block for non-code blocks.
    if (
      block.type !== 'code' &&
      value.length === currentText.length + 1 &&
      value.endsWith('\n')
    ) {
      onEnterKey(block._id);
      return;
    }
    onTextChange(block._id, value);
  };

  const handleKeyPress: NonNullable<TextInputProps['onKeyPress']> = (e) => {
    if (e.nativeEvent.key === 'Backspace' && currentText === '') {
      onBackspaceEmpty(block._id);
    }
  };

  const getTextClassName = (): string => {
    switch (block.type) {
      case 'h1':
        return 'text-2xl font-bold leading-8 text-foreground';
      case 'h2':
        return 'text-xl font-semibold leading-7 text-foreground';
      case 'h3':
        return 'text-lg font-semibold leading-6 text-foreground';
      case 'quote':
        return 'text-base italic leading-6 text-foreground/90';
      case 'to_do':
        return cn(
          'text-base leading-6',
          block.properties.checked
            ? 'text-muted-foreground line-through'
            : 'text-foreground'
        );
      default:
        return 'text-base leading-6 text-foreground';
    }
  };

  const getPlaceholder = (): string => {
    switch (block.type) {
      case 'h1':
        return 'Heading 1';
      case 'h2':
        return 'Heading 2';
      case 'h3':
        return 'Heading 3';
      case 'bulleted_list':
      case 'numbered_list':
        return 'List item';
      case 'to_do':
        return 'To-do';
      case 'quote':
        return 'Quote...';
      case 'code':
        return 'Write code...';
      default:
        return "Type '/' for commands...";
    }
  };

  const renderBody = () => {
    if (block.type === 'divider') {
      return (
        <Pressable
          onPress={() => onFocusBlock(block._id)}
          className="flex-1 py-3"
        >
          <Separator />
        </Pressable>
      );
    }

    if (block.type === 'image') {
      return (
        <View className="flex-1">
          <ImageBlockCard
            block={block}
            onUploadAsset={onUploadImageAsset}
            onUpdateProperties={(updates, immediate) =>
              onUpdateProperties(block._id, updates, immediate)
            }
            onDelete={() => onDeleteBlock(block._id)}
            onOpenImage={
              onOpenImage ? (aspectRatio) => onOpenImage(block._id, aspectRatio) : undefined
            }
          />
        </View>
      );
    }

    if (block.type === 'page') {
      const target = block.properties.targetPageId
        ? allPages.find((p) => p._id === block.properties.targetPageId)
        : undefined;

      return (
        <Pressable
          onPress={() => {
            if (target) onSelectPage(target._id);
          }}
          className="my-1 flex-1 flex-row items-center gap-2.5 rounded-lg border border-border bg-card px-3 py-2.5 active:bg-accent"
        >
          <Text className="text-base">{target?.icon || '📄'}</Text>
          <Text numberOfLines={1} className="flex-1 text-sm font-medium text-foreground">
            {target?.title || currentText || 'Untitled Sub-page'}
          </Text>
          <FileText size={14} color="#9B9B9B" />
        </Pressable>
      );
    }

    if (block.type === 'code') {
      return (
        <View className="my-1 flex-1 overflow-hidden rounded-lg border border-border bg-card">
          <View className="flex-row items-center justify-between border-b border-border px-3 py-1.5">
            <Text className="font-mono text-xs text-muted-foreground">
              {block.properties.language || 'typescript'}
            </Text>
            <Pressable
              onPress={() => {
                setCopiedCode(true);
                setTimeout(() => setCopiedCode(false), 1200);
              }}
              className="flex-row items-center gap-1 rounded px-1.5 py-0.5 active:bg-accent"
            >
              {copiedCode ? (
                <>
                  <Check size={12} color="#34D399" />
                  <Text className="text-[11px] text-emerald-400">Ready</Text>
                </>
              ) : (
                <>
                  <Copy size={12} color="#9B9B9B" />
                  <Text className="text-[11px] text-muted-foreground">Code</Text>
                </>
              )}
            </Pressable>
          </View>
          <TextInput
            ref={(el) => registerInputRef(block._id, el)}
            multiline
            value={currentText}
            onFocus={() => onFocusBlock(block._id)}
            onChangeText={handleChangeText}
            onKeyPress={handleKeyPress}
            placeholder={getPlaceholder()}
            placeholderTextColor="#666666"
            autoCapitalize="none"
            autoCorrect={false}
            textAlignVertical="top"
            className="min-h-[60px] p-3 font-mono text-sm leading-5 text-foreground"
          />
        </View>
      );
    }

    const input = (
      <TextInput
        ref={(el) => registerInputRef(block._id, el)}
        multiline
        value={currentText}
        onFocus={() => onFocusBlock(block._id)}
        onChangeText={handleChangeText}
        onKeyPress={handleKeyPress}
        placeholder={getPlaceholder()}
        placeholderTextColor="#5C5C5C"
        textAlignVertical="top"
        className={cn('flex-1 py-1', getTextClassName())}
      />
    );

    if (block.type === 'bulleted_list') {
      return (
        <View className="flex-1 flex-row items-start gap-2">
          <Text className="mt-1 pl-1 text-base text-foreground/80">•</Text>
          {input}
        </View>
      );
    }

    if (block.type === 'numbered_list') {
      return (
        <View className="flex-1 flex-row items-start gap-2">
          <Text className="mt-1 min-w-[20px] text-right text-sm font-medium text-foreground/80">
            {numberedIndex}.
          </Text>
          {input}
        </View>
      );
    }

    if (block.type === 'to_do') {
      const checked = Boolean(block.properties.checked);
      return (
        <View className="flex-1 flex-row items-start gap-2.5">
          <Pressable
            onPress={() =>
              onUpdateProperties(block._id, { checked: !checked }, true)
            }
            accessibilityRole="checkbox"
            accessibilityState={{ checked }}
            className={cn(
              'mt-1.5 h-5 w-5 items-center justify-center rounded border',
              checked
                ? 'border-primary bg-primary'
                : 'border-muted-foreground bg-background'
            )}
          >
            {checked && <Check size={13} color="#191919" strokeWidth={3} />}
          </Pressable>
          {input}
        </View>
      );
    }

    if (block.type === 'quote') {
      return (
        <View className="flex-1 border-l-[3px] border-foreground/70 pl-3">
          {input}
        </View>
      );
    }

    return input;
  };

  return (
    <View
      onLayout={(e) => onLayoutBlock(block._id, e.nativeEvent.layout.y)}
      className={cn(
        'flex-row items-start gap-1 rounded-lg px-1 py-0.5',
        isFocused && 'bg-accent/35'
      )}
      style={{
        marginLeft: indentMargin,
        borderLeftWidth: depth > 0 ? 1 : 0,
        borderLeftColor: '#333333',
        paddingLeft: depth > 0 ? 8 : 4,
      }}
    >
      {renderBody()}

      <Pressable
        onPress={() => onOpenBlockActions(block._id)}
        accessibilityLabel="Block options"
        className="mt-1 h-7 w-7 items-center justify-center rounded active:bg-accent"
      >
        <MoreVertical size={15} color="#737373" />
      </Pressable>
    </View>
  );
}
