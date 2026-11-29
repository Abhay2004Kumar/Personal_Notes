'use client';

import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Globe,
  Link2,
  Loader2,
  Lock,
  RefreshCw,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { api, ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';
import type { PageShareSettings, ShareMode, UserProfile } from '@/types/notion';

interface ShareDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pageId: string;
  pageTitle: string;
  currentUser: UserProfile;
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
    icon: <Lock className="h-4 w-4" />,
  },
  {
    mode: 'restricted',
    label: 'Invited accounts',
    description: 'Only listed accounts can view via link or Shared with me',
    icon: <Users className="h-4 w-4" />,
  },
  {
    mode: 'public',
    label: 'Anyone with link',
    description: 'Anyone with the link has view-only access to this note',
    icon: <Globe className="h-4 w-4" />,
  },
];

export function ShareDialog({
  open,
  onOpenChange,
  pageId,
  pageTitle,
  currentUser,
}: ShareDialogProps) {
  const [settings, setSettings] = useState<PageShareSettings | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [recipientInput, setRecipientInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedUserId, setCopiedUserId] = useState(false);

  useEffect(() => {
    if (!open) return;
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
  }, [open, pageId]);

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

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = recipientInput.trim();
    if (!trimmed) return;
    await applyUpdate({ addRecipient: trimmed });
    setRecipientInput('');
  };

  const shareUrl =
    settings?.shareToken && typeof window !== 'undefined'
      ? `${window.location.origin}/share/${settings.shareToken}`
      : '';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Share &ldquo;{pageTitle || 'Untitled'}&rdquo;</DialogTitle>
          <DialogDescription>
            Share just this note with view-only access via link, email, or User ID.
          </DialogDescription>
        </DialogHeader>

        {loading || !settings ? (
          <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading sharing settings...
          </div>
        ) : (
          <div className="space-y-4">
            {/* Access Mode Selector */}
            <div className="space-y-1.5">
              {MODE_OPTIONS.map((opt) => {
                const active = settings.shareMode === opt.mode;
                return (
                  <button
                    key={opt.mode}
                    type="button"
                    disabled={saving}
                    onClick={() => void applyUpdate({ shareMode: opt.mode })}
                    className={cn(
                      'flex w-full items-center gap-3 rounded-lg border px-3 py-2 text-left transition-colors',
                      active
                        ? 'border-ring bg-accent text-foreground'
                        : 'border-border bg-card/50 text-muted-foreground hover:bg-accent/50 hover:text-foreground'
                    )}
                  >
                    <span className="shrink-0">{opt.icon}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium">{opt.label}</span>
                      <span className="block text-xs text-muted-foreground">
                        {opt.description}
                      </span>
                    </span>
                    {active && <Check className="h-4 w-4 shrink-0 text-emerald-400" />}
                  </button>
                );
              })}
            </div>

            {/* Invite by Email or User ID */}
            <form onSubmit={(e) => void handleInvite(e)} className="space-y-2">
              <label className="text-xs font-medium text-muted-foreground">
                Invite account by Email or User ID (view-only)
              </label>
              <div className="flex gap-2">
                <Input
                  value={recipientInput}
                  onChange={(e) => setRecipientInput(e.target.value)}
                  placeholder="friend@example.com or 6b0ac4..."
                  className="h-9 text-xs"
                />
                <Button type="submit" size="sm" disabled={saving || !recipientInput.trim()}>
                  <UserPlus className="h-4 w-4" />
                  Share
                </Button>
              </div>
            </form>

            {error && (
              <div className="rounded-md border border-destructive/40 bg-destructive/15 px-3 py-2 text-xs text-destructive">
                {error}
              </div>
            )}

            {/* Shared Recipients List */}
            {settings.sharedWith.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-muted-foreground">
                  Accounts with view access ({settings.sharedWith.length})
                </p>
                <div className="max-h-36 space-y-1 overflow-y-auto rounded-md border p-1.5">
                  {settings.sharedWith.map((person) => (
                    <div
                      key={person._id}
                      className="flex items-center justify-between gap-2 rounded px-2 py-1.5 text-xs hover:bg-accent/50"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-foreground">{person.name}</p>
                        <p className="truncate text-[11px] text-muted-foreground">
                          {person.email} · ID: {person._id}
                        </p>
                      </div>
                      <span className="rounded bg-secondary px-1.5 py-0.5 text-[10px] text-muted-foreground">
                        View only
                      </span>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void applyUpdate({ removeUserId: person._id })}
                        aria-label={`Remove ${person.email}`}
                        className="rounded p-1 text-muted-foreground hover:bg-destructive/20 hover:text-destructive"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Copyable View-Only Link */}
            {settings.shareMode !== 'private' && settings.shareToken && (
              <>
                <Separator />
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                      <Link2 className="h-3.5 w-3.5" />
                      View-only share link
                    </span>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void applyUpdate({ regenerateToken: true })}
                      className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Reset link
                    </button>
                  </div>

                  <div className="flex gap-2">
                    <Input
                      readOnly
                      value={shareUrl}
                      onClick={(e) => e.currentTarget.select()}
                      className="h-9 font-mono text-xs"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        void navigator.clipboard?.writeText(shareUrl);
                        setCopiedLink(true);
                        setTimeout(() => setCopiedLink(false), 1600);
                      }}
                    >
                      {copiedLink ? (
                        <>
                          <Check className="h-4 w-4 text-emerald-400" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-4 w-4" />
                          Copy
                        </>
                      )}
                    </Button>
                  </div>
                </div>
              </>
            )}

            <Separator />

            {/* Own User ID helper */}
            <div className="flex items-center justify-between gap-2 rounded-md bg-secondary/60 px-3 py-2 text-[11px]">
              <div className="min-w-0 flex-1">
                <span className="text-muted-foreground">Your User ID: </span>
                <span className="font-mono text-foreground">{currentUser._id}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(currentUser._id);
                  setCopiedUserId(true);
                  setTimeout(() => setCopiedUserId(false), 1500);
                }}
                className="shrink-0 rounded px-2 py-0.5 text-foreground hover:bg-accent"
              >
                {copiedUserId ? 'Copied' : 'Copy ID'}
              </button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
