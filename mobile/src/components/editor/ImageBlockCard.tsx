import * as ImagePicker from 'expo-image-picker';
import { Camera, ImagePlus, Link2, RefreshCw, Trash2 } from 'lucide-react-native';
import React, { memo, useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, TextInput, View } from 'react-native';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';
import { resolveMediaUrl, type LocalImageAsset } from '@/lib/api';
import type { BlockItem, BlockProperties } from '@/types/notion';
import { BlockImagePreview } from './BlockImagePreview';

export interface UploadedImagePayload {
  url: string;
  publicId?: string;
}

interface ImageBlockCardProps {
  block: BlockItem;
  onUploadAsset: (asset: LocalImageAsset) => Promise<UploadedImagePayload>;
  onUpdateProperties: (
    blockId: string,
    updates: Partial<BlockProperties>,
    immediate?: boolean
  ) => void;
  onDelete: (blockId: string) => void;
  onOpenImage?: (blockId: string, aspectRatio: number | null) => void;
}

export const ImageBlockCard = memo(function ImageBlockCard({
  block,
  onUploadAsset,
  onUpdateProperties,
  onDelete,
  onOpenImage,
}: ImageBlockCardProps) {
  const [uploading, setUploading] = useState(false);
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [error, setError] = useState<string | null>(null);

  const pickImage = async (source: 'library' | 'camera') => {
    setError(null);
    try {
      const permission =
        source === 'camera'
          ? await ImagePicker.requestCameraPermissionsAsync()
          : await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!permission.granted) {
        setError(
          source === 'camera'
            ? 'Camera permission is required to capture photos.'
            : 'Photo library permission is required to upload images.'
        );
        return;
      }

      const result =
        source === 'camera'
          ? await ImagePicker.launchCameraAsync({
              mediaTypes: ['images'],
              quality: 0.85,
            })
          : await ImagePicker.launchImageLibraryAsync({
              mediaTypes: ['images'],
              quality: 0.85,
            });

      if (result.canceled || !result.assets?.[0]) {
        return;
      }

      const asset = result.assets[0];
      setUploading(true);
      const uploaded = await onUploadAsset({
        uri: asset.uri,
        fileName: asset.fileName,
        mimeType: asset.mimeType,
      });

      onUpdateProperties(
        block._id,
        {
          url: uploaded.url,
          publicId: uploaded.publicId,
          alt: block.properties.alt || asset.fileName || 'Uploaded image',
          width: block.properties.width ?? 100,
        },
        true
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleOpenPreview = useCallback(
    (aspectRatio: number | null) => {
      onOpenImage?.(block._id, aspectRatio);
    },
    [block._id, onOpenImage]
  );

  const widthPercent =
    typeof block.properties.width === 'number'
      ? Math.min(100, Math.max(25, block.properties.width))
      : 100;

  if (!block.properties.url) {
    return (
      <View className="my-2 gap-3 rounded-xl border border-dashed border-border bg-card p-4">
        {uploading ? (
          <View className="flex-row items-center justify-center gap-2 py-4">
            <ActivityIndicator size="small" color="#EBEBEB" />
            <Text className="text-xs text-muted-foreground">
              Uploading image to cloud storage...
            </Text>
          </View>
        ) : (
          <>
            <View className="flex-row flex-wrap justify-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                onPress={() => void pickImage('library')}
              >
                <ImagePlus size={15} color="#EBEBEB" />
                <Text>Gallery</Text>
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onPress={() => void pickImage('camera')}
              >
                <Camera size={15} color="#EBEBEB" />
                <Text>Camera</Text>
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onPress={() => setShowUrlInput((v) => !v)}
              >
                <Link2 size={15} color="#EBEBEB" />
                <Text>URL</Text>
              </Button>
              <Button size="sm" variant="ghost" onPress={() => onDelete(block._id)}>
                <Trash2 size={15} color="#E04F4F" />
              </Button>
            </View>

            {showUrlInput && (
              <View className="flex-row items-center gap-2">
                <Input
                  value={urlInput}
                  onChangeText={setUrlInput}
                  placeholder="https://..."
                  autoCapitalize="none"
                  className="h-9 flex-1 bg-background text-xs"
                />
                <Button
                  size="sm"
                  onPress={() => {
                    const trimmed = urlInput.trim();
                    if (trimmed) {
                      onUpdateProperties(block._id, { url: trimmed, width: 100 }, true);
                      setUrlInput('');
                    }
                  }}
                >
                  <Text>Embed</Text>
                </Button>
              </View>
            )}
          </>
        )}

        {error && <Text className="text-center text-xs text-destructive">{error}</Text>}
      </View>
    );
  }

  return (
    <View className="my-2 items-center rounded-xl border border-border bg-card p-2.5">
      <BlockImagePreview
        uri={resolveMediaUrl(block.properties.url)}
        widthPercent={widthPercent}
        caption={block.properties.caption}
        alt={block.properties.alt}
        onOpen={onOpenImage ? handleOpenPreview : undefined}
      />

      <View className="mt-2.5 w-full flex-row items-center justify-between gap-2">
        <View className="flex-row items-center gap-1">
          {([50, 75, 100] as const).map((pct) => (
            <Pressable
              key={pct}
              onPress={() => onUpdateProperties(block._id, { width: pct }, true)}
              className={`rounded px-2 py-1 ${
                widthPercent === pct ? 'bg-primary' : 'bg-secondary'
              }`}
            >
              <Text
                className={`text-[11px] font-medium ${
                  widthPercent === pct ? 'text-primary-foreground' : 'text-muted-foreground'
                }`}
              >
                {pct}%
              </Text>
            </Pressable>
          ))}
        </View>

        <View className="flex-row items-center gap-1">
          <Pressable
            onPress={() => void pickImage('library')}
            accessibilityLabel="Replace image"
            className="rounded p-1.5 active:bg-accent"
          >
            <RefreshCw size={15} color="#9B9B9B" />
          </Pressable>
          <Pressable
            onPress={() => onDelete(block._id)}
            accessibilityLabel="Delete image block"
            className="rounded p-1.5 active:bg-destructive/20"
          >
            <Trash2 size={15} color="#E04F4F" />
          </Pressable>
        </View>
      </View>

      <TextInput
        value={block.properties.caption ?? ''}
        onChangeText={(caption) => onUpdateProperties(block._id, { caption })}
        placeholder="Write a caption..."
        placeholderTextColor="#737373"
        className="mt-1.5 w-full text-center text-xs text-muted-foreground"
      />

      {uploading && (
        <View className="mt-1 flex-row items-center gap-1.5">
          <ActivityIndicator size="small" color="#EBEBEB" />
          <Text className="text-[11px] text-muted-foreground">Replacing...</Text>
        </View>
      )}
    </View>
  );
});
