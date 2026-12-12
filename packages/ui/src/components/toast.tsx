'use client';

import * as React from 'react';
import { AlertCircle, CheckCircle2, Info, TriangleAlert, X } from 'lucide-react';
import { Toast as ToastPrimitive } from 'radix-ui';
import { cn } from '../lib/cn.js';

export type ToastVariant = 'default' | 'success' | 'warning' | 'danger' | 'info';

export const ToastProvider = ToastPrimitive.Provider;

export const ToastViewport = React.forwardRef<
  React.ComponentRef<typeof ToastPrimitive.Viewport>,
  React.ComponentPropsWithoutRef<typeof ToastPrimitive.Viewport>
>(({ className, ...props }, ref) => (
  <ToastPrimitive.Viewport
    ref={ref}
    className={cn(
      'fixed bottom-4 right-4 z-[var(--z-toast)] flex max-h-screen w-full max-w-sm flex-col gap-2 outline-none',
      className,
    )}
    {...props}
  />
));
ToastViewport.displayName = 'ToastViewport';

const variantStyles: Record<ToastVariant, string> = {
  default: 'border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text)]',
  success:
    'border-[var(--color-success-200)] bg-[var(--color-success-50)] text-[var(--color-success-700)]',
  warning:
    'border-[var(--color-warning-200)] bg-[var(--color-warning-50)] text-[var(--color-warning-700)]',
  danger:
    'border-[var(--color-danger-200)] bg-[var(--color-danger-50)] text-[var(--color-danger-700)]',
  info: 'border-[var(--color-info-200)] bg-[var(--color-info-50)] text-[var(--color-info-700)]',
};

const variantIcons: Record<ToastVariant, React.ReactNode> = {
  default: null,
  success: <CheckCircle2 className="h-4 w-4 shrink-0" />,
  warning: <TriangleAlert className="h-4 w-4 shrink-0" />,
  danger: <AlertCircle className="h-4 w-4 shrink-0" />,
  info: <Info className="h-4 w-4 shrink-0" />,
};

export interface ToastProps extends React.ComponentPropsWithoutRef<typeof ToastPrimitive.Root> {
  variant?: ToastVariant;
}

export const Toast = React.forwardRef<React.ComponentRef<typeof ToastPrimitive.Root>, ToastProps>(
  ({ className, variant = 'default', children, ...props }, ref) => (
    <ToastPrimitive.Root
      ref={ref}
      className={cn(
        'group pointer-events-auto relative flex w-full items-start gap-2.5 overflow-hidden rounded-[var(--radius-md)] border p-3.5 pr-8 shadow-[var(--shadow-lg)] transition-all',
        variantStyles[variant],
        className,
      )}
      {...props}
    >
      {variantIcons[variant] ? <div className="pt-0.5">{variantIcons[variant]}</div> : null}
      <div className="flex-1 space-y-0.5">{children}</div>
    </ToastPrimitive.Root>
  ),
);
Toast.displayName = 'Toast';

export const ToastTitle = React.forwardRef<
  React.ComponentRef<typeof ToastPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof ToastPrimitive.Title>
>(({ className, ...props }, ref) => (
  <ToastPrimitive.Title
    ref={ref}
    className={cn('text-[var(--text-base)] font-semibold leading-snug', className)}
    {...props}
  />
));
ToastTitle.displayName = 'ToastTitle';

export const ToastDescription = React.forwardRef<
  React.ComponentRef<typeof ToastPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof ToastPrimitive.Description>
>(({ className, ...props }, ref) => (
  <ToastPrimitive.Description
    ref={ref}
    className={cn('text-[var(--text-sm)] opacity-90', className)}
    {...props}
  />
));
ToastDescription.displayName = 'ToastDescription';

export const ToastAction = React.forwardRef<
  React.ComponentRef<typeof ToastPrimitive.Action>,
  React.ComponentPropsWithoutRef<typeof ToastPrimitive.Action>
>(({ className, ...props }, ref) => (
  <ToastPrimitive.Action
    ref={ref}
    className={cn(
      'mt-1.5 inline-flex h-7 items-center justify-center rounded-[var(--radius-sm)] border border-current/25 bg-white/70 px-2.5 text-xs font-medium transition-colors hover:bg-white cursor-pointer',
      className,
    )}
    {...props}
  />
));
ToastAction.displayName = 'ToastAction';

export const ToastClose = React.forwardRef<
  React.ComponentRef<typeof ToastPrimitive.Close>,
  React.ComponentPropsWithoutRef<typeof ToastPrimitive.Close>
>(({ className, ...props }, ref) => (
  <ToastPrimitive.Close
    ref={ref}
    aria-label="Đóng thông báo"
    className={cn(
      'absolute right-2 top-2 inline-flex h-6 w-6 items-center justify-center rounded-[var(--radius-xs)] opacity-70 transition-opacity hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)] cursor-pointer',
      className,
    )}
    {...props}
  >
    <X className="h-3.5 w-3.5" />
  </ToastPrimitive.Close>
));
ToastClose.displayName = 'ToastClose';

/* ---------- Imperative Toast Store & Toaster ---------- */
export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant?: ToastVariant;
  duration?: number;
  actionLabel?: string;
  onAction?: () => void;
}

type Listener = (items: ToastItem[]) => void;
let toastCounter = 0;
let memoryToasts: ToastItem[] = [];
const listeners = new Set<Listener>();

function emitToasts() {
  for (const listener of listeners) {
    listener(memoryToasts);
  }
}

export function toast(input: Omit<ToastItem, 'id'>): string {
  toastCounter += 1;
  const id = `toast-${toastCounter}`;
  memoryToasts = [...memoryToasts, { ...input, id }];
  emitToasts();
  return id;
}

export function dismissToast(id: string): void {
  memoryToasts = memoryToasts.filter((t) => t.id !== id);
  emitToasts();
}

export function useToasts(): ToastItem[] {
  const [items, setItems] = React.useState<ToastItem[]>(memoryToasts);
  React.useEffect(() => {
    listeners.add(setItems);
    return () => {
      listeners.delete(setItems);
    };
  }, []);
  return items;
}

export function Toaster() {
  const items = useToasts();
  return (
    <ToastProvider swipeDirection="right">
      {items.map((item) => (
        <Toast
          key={item.id}
          variant={item.variant ?? 'default'}
          duration={item.duration ?? 4500}
          onOpenChange={(open) => {
            if (!open) dismissToast(item.id);
          }}
        >
          <ToastTitle>{item.title}</ToastTitle>
          {item.description ? <ToastDescription>{item.description}</ToastDescription> : null}
          {item.actionLabel && item.onAction ? (
            <ToastAction altText={item.actionLabel} onClick={item.onAction}>
              {item.actionLabel}
            </ToastAction>
          ) : null}
          <ToastClose />
        </Toast>
      ))}
      <ToastViewport />
    </ToastProvider>
  );
}
