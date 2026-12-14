import { ImageOff, Maximize2, RotateCw } from 'lucide-react-native';
import React, { memo, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Keyboard,
  Platform,
  Pressable,
  useWindowDimensions,
  View,
} from 'react-native';
import { Text } from '@/components/ui/text';
import { ImageViewerModal } from './ImageViewerModal';

interface BlockImagePreviewProps {
  uri: string;
  widthPercent?: number;
  caption?: string | null;
  alt?: string | null;
  onOpen?: (aspectRatio: number | null) => void;
}

// Cache resolved aspect ratios across FlatList cell recycling so scrolling never jumps.
const aspectRatioCache = new Map<string, number>();

export const BlockImagePreview = memo(function BlockImagePreview({
  uri,
  widthPercent = 100,
  caption,
  alt,
  onOpen,
}: BlockImagePreviewProps) {
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const [aspectRatio, setAspectRatio] = useState<number | null>(
    () => (uri ? aspectRatioCache.get(uri) ?? null : null)
  );
  const [containerWidth, setContainerWidth] = useState(() =>
    Math.max(120, Math.round(((windowWidth - 56) * Math.min(100, Math.max(25, widthPercent))) / 100))
  );
  const [loading, setLoading] = useState(() => !(uri && aspectRatioCache.has(uri)));
  const [error, setError] = useState(false);
  const [retryKey, setRetryKey] = useState(0);
  const [viewerOpen, setViewerOpen] = useState(false);

  const clampedWidth = Math.min(100, Math.max(25, widthPercent));
  const maxInlineHeight = Math.max(240, Math.round(windowHeight * 0.65));

  useEffect(() => {
    const cached = uri ? aspectRatioCache.get(uri) ?? null : null;
    setAspectRatio(cached);
    setLoading(!cached);
    setError(false);

    if (!uri) {
      setLoading(false);
      setError(true);
      return;
    }

    if (cached) {
      return;
    }

    let active = true;
    Image.getSize(
      uri,
      (width, height) => {
        if (active && width > 0 && height > 0) {
          const ratio = width / height;
          aspectRatioCache.set(uri, ratio);
          setAspectRatio(ratio);
        }
      },
      () => {
        // Fallback: <Image onLoad / onError> handles final status
      }
    );

    return () => {
      active = false;
    };
  }, [uri, retryKey]);

  const hasExactSize = containerWidth > 0 && aspectRatio !== null && aspectRatio > 0;
  let displayWidth: number | undefined;
  let displayHeight: number | undefined;

  if (hasExactSize && aspectRatio) {
    const naturalHeight = containerWidth / aspectRatio;
    if (naturalHeight > maxInlineHeight) {
      displayHeight = maxInlineHeight;
      displayWidth = maxInlineHeight * aspectRatio;
    } else {
      displayWidth = containerWidth;
      displayHeight = naturalHeight;
    }
  }

  return (
    <View
      style={{ width: `${clampedWidth}%` }}
      onLayout={(e) => {
        const nextWidth = e.nativeEvent.layout.width;
        if (nextWidth > 0 && Math.abs(nextWidth - containerWidth) > 1) {
          setContainerWidth(nextWidth);
        }
      }}
      className="items-center"
    >
      {error ? (
        <View className="w-full items-center justify-center gap-2 rounded-lg border border-border bg-secondary/40 px-4 py-8">
          <ImageOff size={22} color="#9B9B9B" />
          <Text className="text-center text-xs text-muted-foreground">
            Unable to load image
          </Text>
          <Pressable
            onPress={() => {
              aspectRatioCache.delete(uri);
              setError(false);
              setLoading(true);
              setRetryKey((k) => k + 1);
            }}
            className="mt-1 flex-row items-center gap-1.5 rounded-md bg-secondary px-3 py-1.5 active:bg-accent"
          >
            <RotateCw size={12} color="#EBEBEB" />
            <Text className="text-xs font-medium text-foreground">Retry</Text>
          </Pressable>
        </View>
      ) : (
        <Pressable
          onPress={() => {
            Keyboard.dismiss();
            if (onOpen) {
              onOpen(aspectRatio);
            } else {
              setViewerOpen(true);
            }
          }}
          accessibilityRole="button"
          accessibilityLabel="Open image full screen"
          className="relative items-center justify-center overflow-hidden rounded-lg bg-secondary/35 active:opacity-90"
          style={
            hasExactSize
              ? { width: displayWidth, height: displayHeight }
              : { width: '100%', height: 200 }
          }
        >
          <Image
            key={`${uri}-${retryKey}`}
            source={{ uri }}
            resizeMode="contain"
            resizeMethod="resize"
            fadeDuration={Platform.OS === 'android' ? 0 : undefined}
            onLoad={(e) => {
              const src = e.nativeEvent?.source;
              if (src && src.width > 0 && src.height > 0) {
                const ratio = src.width / src.height;
                aspectRatioCache.set(uri, ratio);
                setAspectRatio(ratio);
              }
              setLoading(false);
            }}
            onError={() => {
              setLoading(false);
              setError(true);
            }}
            style={
              hasExactSize
                ? { width: displayWidth, height: displayHeight }
                : { width: '100%', height: 200 }
            }
          />

          {loading && (
            <View
              pointerEvents="none"
              className="absolute inset-0 items-center justify-center bg-secondary/40"
            >
              <ActivityIndicator size="small" color="#EBEBEB" />
            </View>
          )}

          {!loading && (
            <View
              pointerEvents="none"
              className="absolute right-2 top-2 rounded-full bg-black/55 p-1.5"
            >
              <Maximize2 size={13} color="#FFFFFF" />
            </View>
          )}
        </Pressable>
      )}

      {!onOpen && (
        <ImageViewerModal
          visible={viewerOpen}
          images={[
            {
              id: uri,
              uri,
              caption,
              alt,
              aspectRatio,
            },
          ]}
          initialIndex={0}
          onClose={() => setViewerOpen(false)}
        />
      )}
    </View>
  );
});
