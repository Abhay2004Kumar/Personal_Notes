'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import React, { useCallback, useEffect, useState } from 'react';
import { Eye, FileText, Loader2, Lock } from 'lucide-react';
import { AuthScreen } from '@/components/auth/AuthScreen';
import { ReadOnlyNoteView } from '@/components/editor/ReadOnlyNoteView';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/context/AuthContext';
import { api, ApiError } from '@/lib/api';
import type { SharedPageDetailResponse } from '@/types/notion';

export default function SharedNotePage() {
  const params = useParams<{ token: string }>();
  const token = typeof params?.token === 'string' ? params.token : '';
  const { user, loading: authLoading } = useAuth();

  const [data, setData] = useState<SharedPageDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [requiresAuth, setRequiresAuth] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadSharedNote = useCallback(async () => {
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
      void loadSharedNote();
    }
  }, [authLoading, loadSharedNote, user]);

  if (authLoading || loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-sm text-muted-foreground">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Loading shared note...
      </div>
    );
  }

  if (requiresAuth && !user) {
    return (
      <div className="min-h-screen bg-background">
        <div className="border-b bg-card px-4 py-2.5 text-center text-xs text-muted-foreground">
          This note is shared privately with invited accounts. Sign in to view it.
        </div>
        <AuthScreen />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-background px-6 text-center">
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl border bg-card">
          <Lock className="h-5 w-5 text-muted-foreground" />
        </div>
        <h1 className="text-lg font-semibold">Cannot open shared note</h1>
        <p className="mt-1 max-w-md text-sm text-muted-foreground">
          {error || 'This link may be invalid or sharing was disabled by the owner.'}
        </p>
        <Button asChild className="mt-5" variant="secondary">
          <Link href="/">Go to Personal Notes</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-20 flex h-12 items-center justify-between border-b bg-background/90 px-4 backdrop-blur-sm">
        <Link href="/" className="flex items-center gap-2 text-sm font-medium text-foreground">
          <FileText className="h-4 w-4" />
          Personal Notes
        </Link>

        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-0.5 text-xs text-muted-foreground">
            <Eye className="h-3 w-3" />
            View only
          </span>
          <Button asChild size="sm" variant="outline">
            <Link href="/">{user ? 'My Workspace' : 'Sign In'}</Link>
          </Button>
        </div>
      </header>

      <ReadOnlyNoteView
        page={data.page}
        blocks={data.blocks}
        owner={data.owner}
        showOutline
      />
    </div>
  );
}
