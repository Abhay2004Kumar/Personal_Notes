import { FileText } from 'lucide-react-native';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';
import { useAuth } from '@/context/AuthContext';
import { ApiError } from '@/lib/api';

export function AuthScreen() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    setError(null);
    if (!email.trim() || !password) {
      setError('Email and password are required.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(email.trim(), password);
      } else {
        await register(email.trim(), password, name.trim() || undefined);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError(`Unable to reach backend at server. Check that the server is running.`);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-background">
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        className="flex-1"
      >
        <ScrollView
          contentContainerClassName="flex-grow justify-center px-5 py-8"
          keyboardShouldPersistTaps="handled"
        >
          <Card className="mx-auto w-full max-w-md">
            <CardHeader className="items-center">
              <View className="mb-2 h-12 w-12 items-center justify-center rounded-xl bg-primary">
                <FileText size={22} color="#191919" />
              </View>
              <CardTitle>PersonalNotion</CardTitle>
              <CardDescription className="text-center">
                {mode === 'login'
                  ? 'Sign in to access your private cloud workspace'
                  : 'Create an isolated account synced with MongoDB & Cloudinary'}
              </CardDescription>
            </CardHeader>

            <CardContent className="gap-4">
              <View className="flex-row rounded-lg bg-secondary p-1">
                <Pressable
                  onPress={() => {
                    setMode('login');
                    setError(null);
                  }}
                  className={`flex-1 items-center rounded-md py-2 ${mode === 'login' ? 'bg-card' : ''
                    }`}
                >
                  <Text
                    className={`text-xs font-medium ${mode === 'login' ? 'text-foreground' : 'text-muted-foreground'
                      }`}
                  >
                    Sign In
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    setMode('register');
                    setError(null);
                  }}
                  className={`flex-1 items-center rounded-md py-2 ${mode === 'register' ? 'bg-card' : ''
                    }`}
                >
                  <Text
                    className={`text-xs font-medium ${mode === 'register' ? 'text-foreground' : 'text-muted-foreground'
                      }`}
                  >
                    Create Account
                  </Text>
                </Pressable>
              </View>

              {mode === 'register' && (
                <View className="gap-1.5">
                  <Text className="text-xs font-medium text-muted-foreground">
                    Display Name
                  </Text>
                  <Input
                    value={name}
                    onChangeText={setName}
                    placeholder="Alex Rivera"
                    autoCapitalize="words"
                  />
                </View>
              )}

              <View className="gap-1.5">
                <Text className="text-xs font-medium text-muted-foreground">
                  Email Address
                </Text>
                <Input
                  value={email}
                  onChangeText={setEmail}
                  placeholder="you@example.com"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </View>

              <View className="gap-1.5">
                <Text className="text-xs font-medium text-muted-foreground">
                  Password
                </Text>
                <Input
                  value={password}
                  onChangeText={setPassword}
                  placeholder={mode === 'register' ? 'At least 6 characters' : 'Enter password'}
                  secureTextEntry
                />
              </View>

              {error && (
                <View className="rounded-md border border-destructive/40 bg-destructive/15 px-3 py-2">
                  <Text className="text-xs text-destructive">{error}</Text>
                </View>
              )}

              <Button onPress={() => void handleSubmit()} disabled={submitting} className="mt-1">
                {submitting && <ActivityIndicator size="small" color="#191919" />}
                <Text>
                  {mode === 'login' ? 'Sign In to Workspace' : 'Create Private Workspace'}
                </Text>
              </Button>


            </CardContent>
          </Card>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
