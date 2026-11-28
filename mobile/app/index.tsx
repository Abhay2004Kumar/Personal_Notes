import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { AuthScreen } from '@/components/auth/AuthScreen';
import { Text } from '@/components/ui/text';
import { MobileWorkspace } from '@/components/workspace/MobileWorkspace';
import { useAuth } from '@/context/AuthContext';

export default function HomeScreen() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <ActivityIndicator size="small" color="#EBEBEB" />
        <Text className="mt-3 text-xs text-muted-foreground">
          Restoring workspace session...
        </Text>
      </View>
    );
  }

  if (!user) {
    return <AuthScreen />;
  }

  return <MobileWorkspace />;
}
