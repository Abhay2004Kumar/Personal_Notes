import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeft, Eye, ListTree, Lock } from 'lucide-react-native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AuthScreen } from '@/components/auth/AuthScreen';
import { HeadingOutlineModal } from '@/components/editor/HeadingOutlineModal';
import { ReadOnlyBlockList } from '@/components/editor/ReadOnlyBlockList';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { useAuth } from '@/context/AuthContext';
import { api, ApiError, resolveMediaUrl } from '@/lib/api';
import type { SharedPageDetailResponse } from '@/types/notion';

export default function SharedNoteRouteScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();

  const [data, setData] = useState<SharedPageDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [requiresAuth, setRequiresAuth] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outlineOpen, setOutlineOpen] = useState(false);

  const scrollViewRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);
  const blockYMapRef = useRef<Map<string, number>>(new Map());

  const loadNote = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    setRequiresAuth(false);

    try {
      const res = await api.shared.getByToken(token);
      setData(res);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'AUTH_REQUIRED_FOR_SHARED_PAGE') {
        setRequiresAuth(true);
      } else {
        setError(err instanceof Error ? err.message : 'Unable to open shared note');
      }
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (!authLoading) {
      void loadNote();
    }
  }, [authLoading, loadNote, user]);

  if (authLoading || loading) {
    return (
      <SafeAreaView className="flex-1 items-center justify-center bg-background">
        <ActivityIndicator size="small" color="#EBEBEB" />
        <Text className="mt-3 text-xs text-muted-foreground">
          Loading shared note...
        </Text>
      </SafeAreaView>
    );
  }

  if (requiresAuth && !user) {
    return (
      <View className="flex-1 bg-background">
        <View className="border-b border-border bg-card px-4 py-3">
          <Text className="text-center text-xs text-muted-foreground">
            This note is shared with specific accounts. Sign in to view it.
          </Text>
        </View>
        <AuthScreen />
      </View>
    );
  }

  if (error || !data) {
    return (
      <SafeAreaView className="flex-1 items-center justify-center bg-background px-6">
        <View className="mb-3 h-12 w-12 items-center justify-center rounded-xl border border-border bg-card">
          <Lock size={20} color="#9B9B9B" />
        </View>
        <Text className="text-base font-semibold text-foreground">
          Cannot open shared note
        </Text>
        <Text className="mt-1 text-center text-xs text-muted-foreground">
          {error || 'This link may be invalid or sharing was disabled.'}
        </Text>
        <Button onPress={() => router.replace('/')} variant="secondary" className="mt-5">
          <Text>Back to Workspace</Text>
        </Button>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'left', 'right']}>
      <View className="flex-row items-center justify-between border-b border-border px-3 py-2.5">
        <Pressable
          onPress={() => router.replace('/')}
          className="flex-row items-center gap-2 rounded-md px-2 py-1 active:bg-accent"
        >
          <ArrowLeft size={18} color="#EBEBEB" />
          <Text className="text-sm font-medium text-foreground">Workspace</Text>
        </Pressable>

        <View className="flex-row items-center gap-2">
          <View className="flex-row items-center gap-1 rounded-full bg-secondary px-2.5 py-1">
            <Eye size={13} color="#9B9B9B" />
            <Text className="text-[11px] text-muted-foreground">View only</Text>
          </View>
          <Pressable
            onPress={() => setOutlineOpen(true)}
            className="h-9 w-9 items-center justify-center rounded-md active:bg-accent"
          >
            <ListTree size={18} color="#EBEBEB" />
          </Pressable>
        </View>
      </View>

      <ScrollView ref={scrollViewRef} className="flex-1">
        {data.page.coverUrl && (
          <Image
            source={{ uri: resolveMediaUrl(data.page.coverUrl) }}
            resizeMode="cover"
            className="h-36 w-full bg-card"
          />
        )}

        <View className="px-4 pb-4 pt-6">
          {data.owner && (
            <Text className="mb-2 text-xs text-muted-foreground">
              Shared by {data.owner.name} ({data.owner.email})
            </Text>
          )}
          <View className="flex-row items-start gap-3">
            <Text className="text-3xl">{data.page.icon || '📄'}</Text>
            <Text className="flex-1 text-3xl font-bold text-foreground">
              {data.page.title || 'Untitled'}
            </Text>
          </View>
        </View>

        <ReadOnlyBlockList
          blocks={data.blocks}
          onLayoutBlock={(id, y) => blockYMapRef.current.set(id, y)}
        />
      </ScrollView>

      <HeadingOutlineModal
        visible={outlineOpen}
        blocks={data.blocks}
        activeBlockId={null}
        onClose={() => setOutlineOpen(false)}
        onJumpToHeading={(id) => {
          const y = blockYMapRef.current.get(id);
          if (y !== undefined) {
            scrollViewRef.current?.scrollTo({ y: Math.max(0, y), animated: true });
          }
        }}
      />
    </SafeAreaView>
  );
}
