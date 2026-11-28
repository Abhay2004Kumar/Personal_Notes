import * as React from 'react';
import { View, type ViewProps } from 'react-native';
import { cn } from '@/lib/utils';

export function Skeleton({ className, ...props }: ViewProps) {
  return (
    <View
      className={cn('rounded-md bg-secondary opacity-70', className)}
      {...props}
    />
  );
}
