import * as React from 'react';
import { TextInput, type TextInputProps } from 'react-native';
import { cn } from '@/lib/utils';

export const Input = React.forwardRef<
  React.ElementRef<typeof TextInput>,
  TextInputProps
>(({ className, placeholderTextColor = '#9B9B9B', ...props }, ref) => (
  <TextInput
    ref={ref}
    placeholderTextColor={placeholderTextColor}
    className={cn(
      'h-11 w-full rounded-md border border-input bg-card px-3 text-sm text-foreground',
      className
    )}
    {...props}
  />
));
Input.displayName = 'Input';
