import {
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minus,
  Plus,
  RotateCcw,
  X,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  useWindowDimensions,
  View,
  type ModalProps,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '@/components/ui/text';

export interface GalleryImageItem {
  id: string;
  uri: string;
  caption?: string | null;
  alt?: string | null;
  aspectRatio?: number | null;
}

interface ImageViewerModalProps {
  visible: boolean;
  images: GalleryImageItem[];
  initialIndex?: number;
  onClose: () => void;
}

const SUPPORTED_ORIENTATIONS: ModalProps['supportedOrientations'] = [
  'portrait',
  'portrait-upside-down',
  'landscape',
  'landscape-left',
  'landscape-right',
];

const MIN_SCALE = 1;
const MAX_SCALE = 4;
const DOUBLE_TAP_SCALE = 2.5;
const DOUBLE_TAP_DELAY_MS = 280;
const DISMISS_DRAG_THRESHOLD = 110;
const DISMISS_VELOCITY_THRESHOLD = 0.85;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function computeFittedDimensions(
  aspectRatio: number | null | undefined,
  viewportWidth: number,
  viewportHeight: number
) {
  const effectiveRatio = aspectRatio && aspectRatio > 0 ? aspectRatio : 1;
  const viewportRatio = viewportWidth / Math.max(1, viewportHeight);
  if (effectiveRatio > viewportRatio) {
    return {
      width: viewportWidth,
      height: viewportWidth / effectiveRatio,
    };
  }
  return {
    width: viewportHeight * effectiveRatio,
    height: viewportHeight,
  };
}

export function ImageViewerModal({
  visible,
  images,
  initialIndex = 0,
  onClose,
}: ImageViewerModalProps) {
  const { width: viewportWidth, height: viewportHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  const [currentIndex, setCurrentIndex] = useState(() =>
    clamp(initialIndex, 0, Math.max(0, images.length - 1))
  );
  const [aspectRatios, setAspectRatios] = useState<Record<string, number>>({});
  const [loadedUris, setLoadedUris] = useState<Record<string, boolean>>({});
  const [errorUris, setErrorUris] = useState<Record<string, boolean>>({});
  const [controlsVisible, setControlsVisible] = useState(true);
  const [displayScale, setDisplayScale] = useState(1);
  const [scrollReady, setScrollReady] = useState(initialIndex === 0);

  const scrollViewRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);
  const didInitialScrollRef = useRef(false);

  const scaleAnim = useRef(new Animated.Value(1)).current;
  const txAnim = useRef(new Animated.Value(0)).current;
  const tyAnim = useRef(new Animated.Value(0)).current;
  const backdropOpacity = useRef(new Animated.Value(1)).current;

  const transformRef = useRef({ scale: 1, tx: 0, ty: 0 });
  const lastTapRef = useRef({ time: 0, x: 0, y: 0 });
  const singleTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const currentIndexRef = useRef(currentIndex);
  currentIndexRef.current = currentIndex;

  const currentItem = images[currentIndex] ?? images[0];

  const getItemAspectRatio = useCallback(
    (item: GalleryImageItem | null | undefined) => {
      if (!item) return null;
      return aspectRatios[item.id] ?? item.aspectRatio ?? null;
    },
    [aspectRatios]
  );

  const currentFitted = computeFittedDimensions(
    getItemAspectRatio(currentItem),
    viewportWidth,
    viewportHeight
  );

  const layoutRef = useRef({
    viewportWidth,
    viewportHeight,
    fittedWidth: currentFitted.width,
    fittedHeight: currentFitted.height,
  });
  layoutRef.current = {
    viewportWidth,
    viewportHeight,
    fittedWidth: currentFitted.width,
    fittedHeight: currentFitted.height,
  };

  const setNativeScrollEnabled = useCallback((enabled: boolean) => {
    scrollViewRef.current?.setNativeProps({ scrollEnabled: enabled });
  }, []);

  const getClampedOffsets = useCallback((tx: number, ty: number, scale: number) => {
    const {
      viewportWidth: vw,
      viewportHeight: vh,
      fittedWidth: fw,
      fittedHeight: fh,
    } = layoutRef.current;
    const maxTx = Math.max(0, (fw * scale - vw) / 2);
    const maxTy = Math.max(0, (fh * scale - vh) / 2);
    return {
      tx: clamp(tx, -maxTx, maxTx),
      ty: clamp(ty, -maxTy, maxTy),
    };
  }, []);

  const setTransformImmediate = useCallback(
    (scale: number, tx: number, ty: number) => {
      transformRef.current = { scale, tx, ty };
      scaleAnim.setValue(scale);
      txAnim.setValue(tx);
      tyAnim.setValue(ty);
    },
    [scaleAnim, txAnim, tyAnim]
  );

  const animateTransformTo = useCallback(
    (targetScale: number, targetTx: number, targetTy: number) => {
      const clampedScale = clamp(targetScale, MIN_SCALE, MAX_SCALE);
      const clamped =
        clampedScale <= 1.02
          ? { tx: 0, ty: 0 }
          : getClampedOffsets(targetTx, targetTy, clampedScale);
      const finalScale = clampedScale <= 1.02 ? MIN_SCALE : clampedScale;

      transformRef.current = { scale: finalScale, tx: clamped.tx, ty: clamped.ty };
      setDisplayScale(Number(finalScale.toFixed(2)));
      setNativeScrollEnabled(finalScale <= 1.02);

      Animated.parallel([
        Animated.spring(scaleAnim, {
          toValue: finalScale,
          useNativeDriver: true,
          bounciness: 3,
          speed: 22,
        }),
        Animated.spring(txAnim, {
          toValue: clamped.tx,
          useNativeDriver: true,
          bounciness: 3,
          speed: 22,
        }),
        Animated.spring(tyAnim, {
          toValue: clamped.ty,
          useNativeDriver: true,
          bounciness: 3,
          speed: 22,
        }),
        Animated.timing(backdropOpacity, {
          toValue: 1,
          duration: 160,
          useNativeDriver: true,
        }),
      ]).start();
    },
    [backdropOpacity, getClampedOffsets, scaleAnim, setNativeScrollEnabled, txAnim, tyAnim]
  );

  const resetZoom = useCallback(() => {
    animateTransformTo(1, 0, 0);
  }, [animateTransformTo]);

  const stepZoom = useCallback(
    (delta: number) => {
      const nextScale = clamp(
        Number((transformRef.current.scale + delta).toFixed(2)),
        MIN_SCALE,
        MAX_SCALE
      );
      if (nextScale <= 1.02) {
        animateTransformTo(1, 0, 0);
      } else {
        const scaleRatio = nextScale / transformRef.current.scale;
        animateTransformTo(
          nextScale,
          transformRef.current.tx * scaleRatio,
          transformRef.current.ty * scaleRatio
        );
      }
    },
    [animateTransformTo]
  );

  const goToIndex = useCallback(
    (targetIndex: number) => {
      const bounded = clamp(targetIndex, 0, Math.max(0, images.length - 1));
      if (bounded === currentIndexRef.current) return;
      if (transformRef.current.scale > 1.02) {
        setTransformImmediate(1, 0, 0);
        setDisplayScale(1);
        setNativeScrollEnabled(true);
      }
      setCurrentIndex(bounded);
      scrollViewRef.current?.scrollTo({
        x: bounded * layoutRef.current.viewportWidth,
        y: 0,
        animated: true,
      });
    },
    [images.length, setNativeScrollEnabled, setTransformImmediate]
  );

  // Initialize state whenever modal opens.
  useEffect(() => {
    if (!visible) {
      if (singleTapTimerRef.current) {
        clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      didInitialScrollRef.current = false;
      return;
    }

    const startIdx = clamp(initialIndex, 0, Math.max(0, images.length - 1));
    didInitialScrollRef.current = false;
    setCurrentIndex(startIdx);
    setScrollReady(startIdx === 0);
    setControlsVisible(true);
    setDisplayScale(1);
    setTransformImmediate(1, 0, 0);
    backdropOpacity.setValue(1);
    lastTapRef.current = { time: 0, x: 0, y: 0 };
  }, [visible, initialIndex, images.length, backdropOpacity, setTransformImmediate]);

  // Keep currentIndex valid if images list shrinks while open.
  useEffect(() => {
    if (!visible) return;
    if (images.length === 0) {
      onClose();
      return;
    }
    if (currentIndex >= images.length) {
      const clamped = images.length - 1;
      setCurrentIndex(clamped);
      scrollViewRef.current?.scrollTo({
        x: clamped * viewportWidth,
        y: 0,
        animated: false,
      });
    }
  }, [visible, images.length, currentIndex, viewportWidth, onClose]);

  // Re-align scroll page and clamp pan offsets when orientation / dimensions change.
  useEffect(() => {
    if (!visible) return;
    if (didInitialScrollRef.current) {
      scrollViewRef.current?.scrollTo({
        x: currentIndexRef.current * viewportWidth,
        y: 0,
        animated: false,
      });
    }
    if (transformRef.current.scale > 1.02) {
      const clamped = getClampedOffsets(
        transformRef.current.tx,
        transformRef.current.ty,
        transformRef.current.scale
      );
      setTransformImmediate(transformRef.current.scale, clamped.tx, clamped.ty);
    }
  }, [visible, viewportWidth, viewportHeight, getClampedOffsets, setTransformImmediate]);

  // Pre-resolve natural dimensions for nearby gallery images.
  useEffect(() => {
    if (!visible) return;
    let active = true;
    const nearby = images.slice(
      Math.max(0, currentIndex - 2),
      Math.min(images.length, currentIndex + 3)
    );

    for (const item of nearby) {
      if (!item.uri || aspectRatios[item.id] || item.aspectRatio) continue;
      Image.getSize(
        item.uri,
        (width, height) => {
          if (active && width > 0 && height > 0) {
            setAspectRatios((prev) =>
              prev[item.id] ? prev : { ...prev, [item.id]: width / height }
            );
          }
        },
        () => {
          // <Image onError> handles actual load failures
        }
      );
    }

    return () => {
      active = false;
    };
  }, [visible, images, currentIndex, aspectRatios]);

  const handleTap = useCallback(
    (tapX: number, tapY: number) => {
      const now = Date.now();
      const lastTap = lastTapRef.current;
      const isDoubleTap =
        now - lastTap.time < DOUBLE_TAP_DELAY_MS &&
        Math.hypot(tapX - lastTap.x, tapY - lastTap.y) < 48;

      if (isDoubleTap) {
        if (singleTapTimerRef.current) {
          clearTimeout(singleTapTimerRef.current);
          singleTapTimerRef.current = null;
        }
        lastTapRef.current = { time: 0, x: 0, y: 0 };

        if (transformRef.current.scale > 1.05) {
          animateTransformTo(1, 0, 0);
        } else {
          const { viewportWidth: vw, viewportHeight: vh } = layoutRef.current;
          const fx = tapX - vw / 2;
          const fy = tapY - vh / 2;
          animateTransformTo(
            DOUBLE_TAP_SCALE,
            -fx * (DOUBLE_TAP_SCALE - 1),
            -fy * (DOUBLE_TAP_SCALE - 1)
          );
        }
      } else {
        lastTapRef.current = { time: now, x: tapX, y: tapY };
        singleTapTimerRef.current = setTimeout(() => {
          setControlsVisible((prev) => !prev);
          singleTapTimerRef.current = null;
        }, DOUBLE_TAP_DELAY_MS);
      }
    },
    [animateTransformTo]
  );

  const gestureRef = useRef({
    mode: 'idle' as 'idle' | 'pan' | 'pinch' | 'dismiss',
    panOriginX: 0,
    panOriginY: 0,
    startTx: 0,
    startTy: 0,
    pinchStartDist: 1,
    pinchStartScale: 1,
    pinchStartTx: 0,
    pinchStartTy: 0,
    pinchFocalX: 0,
    pinchFocalY: 0,
  });

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: (evt) =>
        (evt.nativeEvent.touches?.length ?? 0) >= 2,
      onStartShouldSetPanResponderCapture: (evt) =>
        (evt.nativeEvent.touches?.length ?? 0) >= 2,
      onMoveShouldSetPanResponder: (evt, gs) => {
        const touchCount = evt.nativeEvent.touches?.length ?? 0;
        if (touchCount >= 2 || gs.numberActiveTouches >= 2) return true;
        if (transformRef.current.scale > 1.02) {
          return Math.abs(gs.dx) > 4 || Math.abs(gs.dy) > 4;
        }
        // When at 1x zoom, only claim vertical drags for dismiss; let ScrollView handle horizontal paging.
        return Math.abs(gs.dy) > 10 && Math.abs(gs.dy) > Math.abs(gs.dx) * 1.3;
      },
      onMoveShouldSetPanResponderCapture: (evt, gs) => {
        const touchCount = evt.nativeEvent.touches?.length ?? 0;
        if (touchCount >= 2 || gs.numberActiveTouches >= 2) return true;
        return transformRef.current.scale > 1.02 && (Math.abs(gs.dx) > 4 || Math.abs(gs.dy) > 4);
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (evt) => {
        scaleAnim.stopAnimation();
        txAnim.stopAnimation();
        tyAnim.stopAnimation();
        backdropOpacity.stopAnimation();

        const touches = evt.nativeEvent.touches ?? [];
        const g = gestureRef.current;

        if (touches.length >= 2) {
          setNativeScrollEnabled(false);
          const [t0, t1] = touches;
          const { viewportWidth: vw, viewportHeight: vh } = layoutRef.current;
          g.mode = 'pinch';
          g.pinchStartDist = Math.max(
            1,
            Math.hypot(t1.pageX - t0.pageX, t1.pageY - t0.pageY)
          );
          g.pinchStartScale = transformRef.current.scale;
          g.pinchStartTx = transformRef.current.tx;
          g.pinchStartTy = transformRef.current.ty;
          g.pinchFocalX = (t0.pageX + t1.pageX) / 2 - vw / 2;
          g.pinchFocalY = (t0.pageY + t1.pageY) / 2 - vh / 2;
        } else {
          const touch = touches[0] ?? evt.nativeEvent;
          g.panOriginX = touch.pageX ?? 0;
          g.panOriginY = touch.pageY ?? 0;
          g.startTx = transformRef.current.tx;
          g.startTy = transformRef.current.ty;
          if (transformRef.current.scale > 1.02) {
            g.mode = 'pan';
            setNativeScrollEnabled(false);
          } else {
            g.mode = 'dismiss';
            setNativeScrollEnabled(false);
          }
        }
      },
      onPanResponderMove: (evt) => {
        const touches = evt.nativeEvent.touches ?? [];
        const g = gestureRef.current;
        const { viewportWidth: vw, viewportHeight: vh } = layoutRef.current;

        if (touches.length >= 2) {
          const [t0, t1] = touches;
          const dist = Math.max(
            1,
            Math.hypot(t1.pageX - t0.pageX, t1.pageY - t0.pageY)
          );
          const midX = (t0.pageX + t1.pageX) / 2 - vw / 2;
          const midY = (t0.pageY + t1.pageY) / 2 - vh / 2;

          if (g.mode !== 'pinch') {
            setNativeScrollEnabled(false);
            g.mode = 'pinch';
            g.pinchStartDist = dist;
            g.pinchStartScale = transformRef.current.scale;
            g.pinchStartTx = transformRef.current.tx;
            g.pinchStartTy = transformRef.current.ty;
            g.pinchFocalX = midX;
            g.pinchFocalY = midY;
            backdropOpacity.setValue(1);
            return;
          }

          const nextScale = clamp(
            g.pinchStartScale * (dist / g.pinchStartDist),
            0.8,
            MAX_SCALE + 0.5
          );
          const scaleRatio = nextScale / g.pinchStartScale;
          const nextTx = midX - (g.pinchFocalX - g.pinchStartTx) * scaleRatio;
          const nextTy = midY - (g.pinchFocalY - g.pinchStartTy) * scaleRatio;

          setTransformImmediate(nextScale, nextTx, nextTy);
          setDisplayScale(Number(clamp(nextScale, MIN_SCALE, MAX_SCALE).toFixed(2)));
          return;
        }

        const primary = touches[0] ?? evt.nativeEvent;
        if (primary.pageX === undefined || primary.pageY === undefined) return;

        if (g.mode === 'pinch') {
          g.mode = transformRef.current.scale > 1.02 ? 'pan' : 'dismiss';
          g.panOriginX = primary.pageX;
          g.panOriginY = primary.pageY;
          g.startTx = transformRef.current.tx;
          g.startTy = transformRef.current.ty;
          return;
        }

        const dx = primary.pageX - g.panOriginX;
        const dy = primary.pageY - g.panOriginY;

        if (g.mode === 'pan') {
          const clamped = getClampedOffsets(
            g.startTx + dx,
            g.startTy + dy,
            transformRef.current.scale
          );
          setTransformImmediate(transformRef.current.scale, clamped.tx, clamped.ty);
        } else if (g.mode === 'dismiss') {
          setTransformImmediate(1, 0, dy);
          backdropOpacity.setValue(Math.max(0.35, 1 - Math.abs(dy) / 360));
        }
      },
      onPanResponderRelease: (_, gs) => {
        const g = gestureRef.current;

        if (g.mode === 'dismiss') {
          const dy = transformRef.current.ty;
          if (
            Math.abs(dy) > DISMISS_DRAG_THRESHOLD ||
            Math.abs(gs.vy) > DISMISS_VELOCITY_THRESHOLD
          ) {
            const { viewportHeight: vh } = layoutRef.current;
            Animated.parallel([
              Animated.timing(tyAnim, {
                toValue: dy >= 0 ? vh : -vh,
                duration: 170,
                useNativeDriver: true,
              }),
              Animated.timing(backdropOpacity, {
                toValue: 0,
                duration: 170,
                useNativeDriver: true,
              }),
            ]).start(() => {
              onCloseRef.current();
            });
          } else {
            animateTransformTo(1, 0, 0);
          }
          g.mode = 'idle';
          return;
        }

        animateTransformTo(
          transformRef.current.scale,
          transformRef.current.tx,
          transformRef.current.ty
        );
        g.mode = 'idle';
      },
      onPanResponderTerminate: () => {
        gestureRef.current.mode = 'idle';
        animateTransformTo(
          transformRef.current.scale,
          transformRef.current.tx,
          transformRef.current.ty
        );
      },
    })
  ).current;

  const syncIndexFromScroll = useCallback(
    (offsetX: number) => {
      if (viewportWidth <= 0) return;
      const nextIdx = clamp(
        Math.round(offsetX / viewportWidth),
        0,
        Math.max(0, images.length - 1)
      );
      if (nextIdx !== currentIndexRef.current) {
        setCurrentIndex(nextIdx);
      }
    },
    [images.length, viewportWidth]
  );

  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const x = e.nativeEvent.contentOffset.x;
      if (viewportWidth <= 0) return;
      const nearest = Math.round(x / viewportWidth);
      // Update page counter smoothly as soon as the swipe passes midpoint.
      if (
        nearest !== currentIndexRef.current &&
        nearest >= 0 &&
        nearest < images.length
      ) {
        setCurrentIndex(nearest);
      }
    },
    [images.length, viewportWidth]
  );

  const handleScrollEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      syncIndexFromScroll(e.nativeEvent.contentOffset.x);
    },
    [syncIndexFromScroll]
  );

  if (!currentItem) {
    return null;
  }

  const zoomPercentLabel = `${Math.round(displayScale * 100)}%`;
  const isZoomed = displayScale > 1.02;
  const hasMultiple = images.length > 1;
  const captionText = currentItem.caption || currentItem.alt;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      supportedOrientations={SUPPORTED_ORIENTATIONS}
      onRequestClose={onClose}
    >
      {visible ? (
        <View style={styles.root}>
          <StatusBar barStyle="light-content" />

          <Animated.View
            pointerEvents="none"
            style={[styles.backdrop, { opacity: backdropOpacity }]}
          />

          {/* Native Horizontal Pager + Pinch/Pan/Dismiss Gesture Layer */}
          <View style={styles.stage} {...panResponder.panHandlers}>
            <ScrollView
              ref={scrollViewRef}
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              scrollEnabled={!isZoomed && hasMultiple}
              bounces={hasMultiple}
              overScrollMode={hasMultiple ? 'always' : 'never'}
              scrollEventThrottle={16}
              onScroll={handleScroll}
              onMomentumScrollEnd={handleScrollEnd}
              onScrollEndDrag={(e) => {
                // Fallback for platforms where momentum doesn't fire (e.g. web / slow release).
                if (Math.abs(e.nativeEvent.velocity?.x ?? 0) < 0.05) {
                  syncIndexFromScroll(e.nativeEvent.contentOffset.x);
                }
              }}
              onLayout={() => {
                if (!didInitialScrollRef.current) {
                  didInitialScrollRef.current = true;
                  const startIdx = currentIndexRef.current;
                  if (startIdx > 0) {
                    scrollViewRef.current?.scrollTo({
                      x: startIdx * viewportWidth,
                      y: 0,
                      animated: false,
                    });
                  }
                  setScrollReady(true);
                }
              }}
              style={{ width: viewportWidth, height: viewportHeight, opacity: scrollReady ? 1 : 0 }}
            >
              {images.map((item, idx) => {
                const isNear = Math.abs(idx - currentIndex) <= 2;
                const isCurrent = idx === currentIndex;
                const fitted = computeFittedDimensions(
                  getItemAspectRatio(item),
                  viewportWidth,
                  viewportHeight
                );
                const hasError = Boolean(errorUris[item.id]);
                const isLoaded = Boolean(loadedUris[item.id]);

                return (
                  <View
                    key={item.id}
                    style={[
                      styles.page,
                      { width: viewportWidth, height: viewportHeight },
                    ]}
                  >
                    {!isNear ? null : hasError ? (
                      <View className="items-center gap-3 px-6">
                        <Text className="text-sm font-medium text-white">
                          Failed to load full image
                        </Text>
                        <Pressable
                          onPress={onClose}
                          className="rounded-lg bg-white/15 px-4 py-2 active:bg-white/25"
                        >
                          <Text className="text-xs font-medium text-white">Close</Text>
                        </Pressable>
                      </View>
                    ) : (
                      <Pressable
                        onPress={(e) =>
                          handleTap(
                            e.nativeEvent.pageX ?? viewportWidth / 2,
                            e.nativeEvent.pageY ?? viewportHeight / 2
                          )
                        }
                        style={styles.tapArea}
                      >
                        <Animated.View
                          style={
                            isCurrent
                              ? {
                                  transform: [
                                    { translateX: txAnim },
                                    { translateY: tyAnim },
                                    { scale: scaleAnim },
                                  ],
                                }
                              : {
                                  transform: [{ scale: 1 }],
                                }
                          }
                        >
                          <Image
                            source={{ uri: item.uri }}
                            resizeMode="contain"
                            onLoad={(e) => {
                              const src = e.nativeEvent?.source;
                              if (src && src.width > 0 && src.height > 0) {
                                setAspectRatios((prev) =>
                                  prev[item.id]
                                    ? prev
                                    : { ...prev, [item.id]: src.width / src.height }
                                );
                              }
                              setLoadedUris((prev) =>
                                prev[item.id] ? prev : { ...prev, [item.id]: true }
                              );
                            }}
                            onError={() => {
                              setLoadedUris((prev) =>
                                prev[item.id] ? prev : { ...prev, [item.id]: true }
                              );
                              setErrorUris((prev) =>
                                prev[item.id] ? prev : { ...prev, [item.id]: true }
                              );
                            }}
                            style={{
                              width: fitted.width,
                              height: fitted.height,
                            }}
                          />
                        </Animated.View>

                        {!isLoaded && (
                          <View pointerEvents="none" style={styles.loadingOverlay}>
                            <ActivityIndicator size="large" color="#EBEBEB" />
                          </View>
                        )}
                      </Pressable>
                    )}
                  </View>
                );
              })}
            </ScrollView>
          </View>

          {/* Top Chrome */}
          {controlsVisible && (
            <View
              pointerEvents="box-none"
              style={[
                styles.topBar,
                {
                  paddingTop: Math.max(insets.top, 12) + 6,
                  paddingLeft: Math.max(insets.left, 16),
                  paddingRight: Math.max(insets.right, 16),
                },
              ]}
            >
              <Pressable
                onPress={onClose}
                accessibilityLabel="Close image viewer"
                className="h-10 w-10 items-center justify-center rounded-full bg-black/65 active:bg-white/20"
              >
                <X size={20} color="#FFFFFF" />
              </Pressable>

              {hasMultiple && (
                <View className="rounded-full bg-black/65 px-3 py-1.5">
                  <Text className="text-xs font-medium text-white">
                    {currentIndex + 1} / {images.length}
                  </Text>
                </View>
              )}

              <View className="flex-row items-center gap-2">
                {isZoomed ? (
                  <Pressable
                    onPress={resetZoom}
                    accessibilityLabel="Reset zoom"
                    className="flex-row items-center gap-1.5 rounded-full bg-black/65 px-3 py-1.5 active:bg-white/20"
                  >
                    <RotateCcw size={13} color="#FFFFFF" />
                    <Text className="text-xs font-medium text-white">
                      {zoomPercentLabel}
                    </Text>
                  </Pressable>
                ) : (
                  <View className="rounded-full bg-black/55 px-3 py-1.5">
                    <Text className="text-xs font-medium text-white/80">
                      {zoomPercentLabel}
                    </Text>
                  </View>
                )}
              </View>
            </View>
          )}

          {/* Bottom Caption + Gallery / Zoom Controls */}
          {controlsVisible && (
            <View
              pointerEvents="box-none"
              style={[
                styles.bottomBar,
                {
                  paddingBottom: Math.max(insets.bottom, 14) + 8,
                  paddingLeft: Math.max(insets.left, 16),
                  paddingRight: Math.max(insets.right, 16),
                },
              ]}
            >
              {captionText ? (
                <View className="mb-3 max-w-[92%] rounded-xl bg-black/65 px-3.5 py-2">
                  <Text className="text-center text-xs leading-relaxed text-white/90">
                    {captionText}
                  </Text>
                </View>
              ) : null}

              <View className="flex-row items-center gap-1 rounded-full border border-white/15 bg-black/75 px-2 py-1.5">
                {hasMultiple && (
                  <Pressable
                    onPress={() => goToIndex(currentIndex - 1)}
                    disabled={currentIndex === 0}
                    accessibilityLabel="Previous image"
                    className="h-9 w-9 items-center justify-center rounded-full active:bg-white/15"
                  >
                    <ChevronLeft
                      size={18}
                      color={currentIndex === 0 ? '#6B7280' : '#FFFFFF'}
                    />
                  </Pressable>
                )}

                <Pressable
                  onPress={() => stepZoom(-0.5)}
                  disabled={displayScale <= MIN_SCALE}
                  accessibilityLabel="Zoom out"
                  className="h-9 w-9 items-center justify-center rounded-full active:bg-white/15"
                >
                  <Minus
                    size={17}
                    color={displayScale <= MIN_SCALE ? '#6B7280' : '#FFFFFF'}
                  />
                </Pressable>

                <Pressable
                  onPress={() => {
                    if (isZoomed) {
                      resetZoom();
                    } else {
                      animateTransformTo(DOUBLE_TAP_SCALE, 0, 0);
                    }
                  }}
                  accessibilityLabel={isZoomed ? 'Reset zoom to 100%' : 'Zoom to 250%'}
                  className="flex-row items-center gap-1 rounded-full px-3 py-1.5 active:bg-white/15"
                >
                  <Maximize2 size={13} color="#D4D4D8" />
                  <Text className="text-xs font-medium text-white">
                    {isZoomed ? 'Reset' : 'Fit'}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => stepZoom(0.5)}
                  disabled={displayScale >= MAX_SCALE}
                  accessibilityLabel="Zoom in"
                  className="h-9 w-9 items-center justify-center rounded-full active:bg-white/15"
                >
                  <Plus
                    size={17}
                    color={displayScale >= MAX_SCALE ? '#6B7280' : '#FFFFFF'}
                  />
                </Pressable>

                {hasMultiple && (
                  <Pressable
                    onPress={() => goToIndex(currentIndex + 1)}
                    disabled={currentIndex === images.length - 1}
                    accessibilityLabel="Next image"
                    className="h-9 w-9 items-center justify-center rounded-full active:bg-white/15"
                  >
                    <ChevronRight
                      size={18}
                      color={currentIndex === images.length - 1 ? '#6B7280' : '#FFFFFF'}
                    />
                  </Pressable>
                )}
              </View>

              <Text className="mt-2 text-center text-[11px] text-white/55">
                {hasMultiple
                  ? 'Pinch or double-tap to zoom · Swipe left/right for more · Swipe down to close'
                  : 'Pinch or double-tap to zoom · Swipe down to close'}
              </Text>
            </View>
          )}
        </View>
      ) : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: '#050505',
  },
  stage: {
    flex: 1,
    width: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  page: {
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  tapArea: {
    flex: 1,
    width: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    justifyContent: 'center',
    alignItems: 'center',
  },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    zIndex: 10,
    alignItems: 'center',
  },
});
