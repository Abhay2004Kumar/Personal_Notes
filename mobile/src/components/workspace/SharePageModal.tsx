import {
  Check,
  Globe,
  Link2,
  Lock,
  RefreshCw,
  Share2,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  Share,
  View,
} from 'react-native';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { Text } from '@/components/ui/text';
import { api, ApiError, buildShareLink } from '@/lib/api';
import { cn } from '@/lib/utils';
import type { PageShareSettings, ShareMode, UserProfile } from '@/types/notion';

interface SharePageModalProps {
  visible: boolean;
  pageId: string;
  pageTitle: string;
  currentUser: UserProfile;
  onClose: () => void;
}

const MODE_OPTIONS: Array<{
  mode: ShareMode;
  label: string;
  description: string;
  icon: React.ReactNode;
}> = [
  {
    mode: 'private',
    label: 'Private',
    description: 'Only you can access this note',
    icon: <Lock size={16} color="#EBEBEB" />,
  },
  {
    mode: 'restricted',
    label: 'Invited accounts',
    description: 'Only listed accounts can view via link or Shared with me',
    icon: <Users size={16} color="#EBEBEB" />,
  },
  {
    mode: 'public',
    label: 'Anyone with link',
    description: 'Anyone with the link has view-only access to this note',
    icon: <Globe size={16} color="#EBEBEB" />,
  },
];

export function SharePageModal({
  visible,
  pageId,
  pageTitle,
  currentUser,
  onClose,
}: SharePageModalProps) {
  const [settings, setSettings] = useState<PageShareSettings | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [recipientInput, setRecipientInput] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    setLoading(true);
    setError(null);

    api.pages
      .getShare(pageId)
      .then((res) => {
        if (active) setSettings(res);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof ApiError ? err.message : 'Failed to load share settings');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [visible, pageId]);

  const applyUpdate = async (
    payload: Parameters<typeof api.pages.updateShare>[1]
  ) => {
    setError(null);
    setSaving(true);
    try {
      const updated = await api.pages.updateShare(pageId, payload);
      setSettings(updated);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update share settings');
    } finally {
      setSaving(false);
    }
  };

  const handleInvite = async () => {
    const trimmed = recipientInput.trim();
    if (!trimmed) return;
    await applyUpdate({ addRecipient: trimmed });
    setRecipientInput('');
  };

  const shareLink = settings?.shareToken ? buildShareLink(settings.shareToken) : '';

  const handleNativeShare = async () => {
    if (!settings?.shareToken) return;
    await Share.share({
      title: pageTitle || 'Shared Personal Notes',
      message: `View my note "${pageTitle || 'Untitled'}" (read-only):\n${shareLink}\n\nShare Code: ${settings.shareToken}`,
    });
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      supportedOrientations={['portrait', 'portrait-upside-down', 'landscape', 'landscape-left', 'landscape-right']}
      onRequestClose={onClose}
    >
      <View className="flex-1 justify-end bg-black/65">
        <Pressable className="flex-1" onPress={onClose} />

        <View className="max-h-[85%] rounded-t-2xl border-t border-border bg-card px-4 pb-8 pt-4">
          <View className="mb-1 flex-row items-center justify-between">
            <Text numberOfLines={1} className="flex-1 pr-3 text-base font-semibold text-foreground">
              Share &ldquo;{pageTitle || 'Untitled'}&rdquo;
            </Text>
            <Pressable
              onPress={onClose}
              className="rounded-md p-1 active:bg-accent"
            >
              <X size={18} color="#9B9B9B" />
            </Pressable>
          </View>
          <Text className="mb-3 text-xs text-muted-foreground">
            Share just this note with view-only access via link, email, or User ID.
          </Text>

          {loading || !settings ? (
            <View className="flex-row items-center gap-2 py-8">
              <ActivityIndicator size="small" color="#EBEBEB" />
              <Text className="text-xs text-muted-foreground">
                Loading sharing settings...
              </Text>
            </View>
          ) : (
            <ScrollView keyboardShouldPersistTaps="handled" className="gap-3">
              {/* Access Mode */}
              <View className="gap-2">
                {MODE_OPTIONS.map((opt) => {
                  const active = settings.shareMode === opt.mode;
                  return (
                    <Pressable
                      key={opt.mode}
                      disabled={saving}
                      onPress={() => void applyUpdate({ shareMode: opt.mode })}
                      className={cn(
                        'flex-row items-center gap-3 rounded-lg border px-3 py-2.5',
                        active
                          ? 'border-ring bg-accent'
                          : 'border-border bg-background'
                      )}
                    >
                      {opt.icon}
                      <View className="flex-1">
                        <Text className="text-sm font-medium text-foreground">
                          {opt.label}
                        </Text>
                        <Text className="text-[11px] text-muted-foreground">
                          {opt.description}
                        </Text>
                      </View>
                      {active && <Check size={16} color="#34D399" />}
                    </Pressable>
                  );
                })}
              </View>

              {/* Invite by Email or User ID */}
              <View className="mt-4 gap-2">
                <Text className="text-xs font-medium text-muted-foreground">
                  Invite by Email or User ID (view-only)
                </Text>
                <View className="flex-row items-center gap-2">
                  <Input
                    value={recipientInput}
                    onChangeText={setRecipientInput}
                    placeholder="friend@example.com or User ID"
                    autoCapitalize="none"
                    autoCorrect={false}
                    className="h-10 flex-1 bg-background text-xs"
                  />
                  <Button
                    size="sm"
                    disabled={saving || !recipientInput.trim()}
                    onPress={() => void handleInvite()}
                  >
                    <UserPlus size={15} color="#191919" />
                    <Text>Share</Text>
                  </Button>
                </View>
              </View>

              {error && (
                <View className="mt-3 rounded-md border border-destructive/40 bg-destructive/15 px-3 py-2">
                  <Text className="text-xs text-destructive">{error}</Text>
                </View>
              )}

              {/* Recipients List */}
              {settings.sharedWith.length > 0 && (
                <View className="mt-4 gap-1.5">
                  <Text className="text-xs font-medium text-muted-foreground">
                    Accounts with view access ({settings.sharedWith.length})
                  </Text>
                  <View className="gap-1.5 rounded-lg border border-border bg-background p-2">
                    {settings.sharedWith.map((person) => (
                      <View
                        key={person._id}
                        className="flex-row items-center justify-between gap-2 py-1"
                      >
                        <View className="flex-1">
                          <Text numberOfLines={1} className="text-xs font-medium text-foreground">
                            {person.name}
                          </Text>
                          <Text numberOfLines={1} className="text-[11px] text-muted-foreground">
                            {person.email}
                          </Text>
                        </View>
                        <Text className="rounded bg-secondary px-1.5 py-0.5 text-[10px] text-muted-foreground">
                          View only
                        </Text>
                        <Pressable
                          disabled={saving}
                          onPress={() => void applyUpdate({ removeUserId: person._id })}
                          className="p-1.5 active:bg-destructive/20"
                        >
                          <Trash2 size={14} color="#E04F4F" />
                        </Pressable>
                      </View>
                    ))}
                  </View>
                </View>
              )}

              {/* Share Link & Native Share */}
              {settings.shareMode !== 'private' && settings.shareToken && (
                <View className="mt-4 gap-2">
                  <Separator />
                  <View className="flex-row items-center justify-between pt-1">
                    <View className="flex-row items-center gap-1.5">
                      <Link2 size={14} color="#9B9B9B" />
                      <Text className="text-xs font-medium text-muted-foreground">
                        View-only share link
                      </Text>
                    </View>
                    <Pressable
                      disabled={saving}
                      onPress={() => void applyUpdate({ regenerateToken: true })}
                      className="flex-row items-center gap-1 py-1"
                    >
                      <RefreshCw size={12} color="#9B9B9B" />
                      <Text className="text-[11px] text-muted-foreground">Reset link</Text>
                    </Pressable>
                  </View>

                  <View className="rounded-lg border border-border bg-background px-3 py-2">
                    <Text selectable className="font-mono text-xs text-foreground">
                      {shareLink}
                    </Text>
                    <Text selectable className="mt-1 font-mono text-[11px] text-muted-foreground">
                      Code: {settings.shareToken}
                    </Text>
                  </View>

                  <Button onPress={() => void handleNativeShare()} variant="secondary">
                    <Share2 size={15} color="#EBEBEB" />
                    <Text>Send View-Only Link</Text>
                  </Button>
                </View>
              )}

              <View className="mt-4 rounded-lg bg-background px-3 py-2.5">
                <Text className="text-[11px] text-muted-foreground">
                  Your User ID (long-press to copy):
                </Text>
                <Text selectable className="mt-0.5 font-mono text-xs text-foreground">
                  {currentUser._id}
                </Text>
              </View>
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}
