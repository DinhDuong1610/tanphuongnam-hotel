import type * as React from 'react';
import { cn } from '../lib/cn.js';

export interface SkeletonProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'rect' | 'circle' | 'text';
}

export function Skeleton({ variant = 'rect', className, ...props }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'animate-pulse bg-[var(--color-border-subtle)]',
        variant === 'circle'
          ? 'rounded-full'
          : variant === 'text'
            ? 'h-4 w-full rounded-[var(--radius-xs)]'
            : 'rounded-[var(--radius-sm)]',
        className,
      )}
      {...props}
    />
  );
}
