'use client';

import * as React from 'react';
import { Tabs as TabsPrimitive } from 'radix-ui';
import { cn } from '../lib/cn.js';

export const Tabs = TabsPrimitive.Root;

export interface TabsListProps
  extends React.ComponentPropsWithoutRef<typeof TabsPrimitive.List> {
  variant?: 'line' | 'pill';
}

export const TabsList = React.forwardRef<
  React.ComponentRef<typeof TabsPrimitive.List>,
  TabsListProps
>(({ className, variant = 'line', ...props }, ref) => (
  <TabsPrimitive.List
    ref={ref}
    data-variant={variant}
    className={cn(
      'inline-flex max-w-full items-center overflow-x-auto',
      variant === 'line'
        ? 'w-full gap-1 border-b border-[var(--color-border)] bg-transparent'
        : 'gap-1 rounded-[var(--radius-md)] bg-[var(--color-surface-subtle)] p-1',
      className,
    )}
    {...props}
  />
));
TabsList.displayName = 'TabsList';

export interface TabsTriggerProps
  extends React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger> {
  variant?: 'line' | 'pill';
}

export const TabsTrigger = React.forwardRef<
  React.ComponentRef<typeof TabsPrimitive.Trigger>,
  TabsTriggerProps
>(({ className, variant = 'line', ...props }, ref) => (
  <TabsPrimitive.Trigger
    ref={ref}
    className={cn(
      'inline-flex items-center justify-center gap-1.5 whitespace-nowrap font-medium transition-colors cursor-pointer select-none max-xl:min-h-[44px]',
      'text-[var(--text-base)] text-[var(--color-text-muted)] hover:text-[var(--color-text)]',
      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)]',
      'disabled:pointer-events-none disabled:opacity-50',
      variant === 'line'
        ? 'relative -mb-px border-b-2 border-transparent px-3 py-2 data-[state=active]:border-[var(--color-brand)] data-[state=active]:text-[var(--color-brand-700)]'
        : 'rounded-[var(--radius-sm)] px-3 py-1.5 text-[var(--text-sm)] data-[state=active]:bg-[var(--color-surface)] data-[state=active]:text-[var(--color-text)] data-[state=active]:shadow-[var(--shadow-xs)]',
      className,
    )}
    {...props}
  />
));
TabsTrigger.displayName = 'TabsTrigger';

export const TabsContent = React.forwardRef<
  React.ComponentRef<typeof TabsPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Content
    ref={ref}
    className={cn(
      'mt-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)] rounded-[var(--radius-sm)]',
      className,
    )}
    {...props}
  />
));
TabsContent.displayName = 'TabsContent';
