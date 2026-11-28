import * as DialogPrimitive from '@rn-primitives/dialog';
import { X } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, View, type ViewProps } from 'react-native';
import { Text, type TextProps } from '@/components/ui/text';
import { cn } from '@/lib/utils';

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

export function DialogContent({
  className,
  children,
  ...props
}: React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content>) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="absolute inset-0 items-center justify-center bg-black/70 px-4">
        <DialogPrimitive.Content
          className={cn(
            'w-full max-w-md rounded-xl border border-border bg-card p-5 shadow-2xl',
            className
          )}
          {...props}
        >
          {children}
          <DialogPrimitive.Close asChild>
            <Pressable
              accessibilityLabel="Close dialog"
              className="absolute right-3.5 top-3.5 rounded-md p-1.5 active:bg-accent"
            >
              <X size={18} color="#9B9B9B" />
            </Pressable>
          </DialogPrimitive.Close>
        </DialogPrimitive.Content>
      </DialogPrimitive.Overlay>
    </DialogPrimitive.Portal>
  );
}

export function DialogHeader({ className, ...props }: ViewProps) {
  return <View className={cn('mb-3 gap-1 pr-6', className)} {...props} />;
}

export function DialogTitle({ className, ...props }: TextProps) {
  return (
    <DialogPrimitive.Title asChild>
      <Text className={cn('text-lg font-semibold text-foreground', className)} {...props} />
    </DialogPrimitive.Title>
  );
}

export function DialogDescription({ className, ...props }: TextProps) {
  return (
    <DialogPrimitive.Description asChild>
      <Text className={cn('text-xs text-muted-foreground', className)} {...props} />
    </DialogPrimitive.Description>
  );
}
