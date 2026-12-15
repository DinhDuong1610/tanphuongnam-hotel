'use client';

import * as React from 'react';
import { cn } from '../lib/cn.js';

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  error?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, error = false, size = 'md', rows = 3, ...props }, ref) => {
    return (
      <textarea
        ref={ref}
        rows={rows}
        aria-invalid={error || undefined}
        className={cn(
          'w-full max-xl:min-h-[44px] rounded-[var(--radius-sm)] border border-[var(--color-border-strong)] bg-[var(--color-surface)]',
          'text-[var(--color-text)] placeholder:text-[var(--color-text-placeholder)]',
          'transition-colors shadow-[var(--shadow-xs)] resize-y',
          'focus-visible:outline-none focus-visible:border-[var(--color-brand)] focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)]',
          'disabled:cursor-not-allowed disabled:bg-[var(--color-surface-subtle)] disabled:text-[var(--color-text-muted)]',
          size === 'sm' ? 'px-2 py-1.5 text-[var(--text-sm)]' : size === 'lg' ? 'px-3 py-2.5 text-[var(--text-md)]' : 'px-2.5 py-2 text-[var(--text-base)]',
          error && 'border-[var(--color-danger-600)] focus-visible:border-[var(--color-danger-600)] focus-visible:ring-[rgba(220,38,38,0.22)]',
          className,
        )}
        {...props}
      />
    );
  },
);
Textarea.displayName = 'Textarea';
