'use client';

import React from 'react';
import { Loader2 } from 'lucide-react';
import { AuthScreen } from '@/components/auth/AuthScreen';
import { WorkspaceShell } from '@/components/workspace/WorkspaceShell';
import { useAuth } from '@/context/AuthContext';

export default function HomePage() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-sm text-muted-foreground">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Restoring workspace session...
      </div>
    );
  }

  if (!user) {
    return <AuthScreen />;
  }

  return <WorkspaceShell />;
}
