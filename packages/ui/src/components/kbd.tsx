import type { HTMLAttributes } from 'react';
import { cn } from '../lib/cn.js';

export interface KbdProps extends HTMLAttributes<HTMLElement> {
  size?: 'sm' | 'md';
}

export function Kbd({ size = 'sm', className, children, ...props }: KbdProps) {
  return (
    <kbd
      className={cn(
        'inline-flex items-center justify-center rounded-[var(--radius-xs)] border border-[var(--color-border-strong)] bg-[var(--color-surface-muted)] font-[var(--font-mono)] font-medium text-[var(--color-text-secondary)] shadow-[0_1px_0_var(--color-border)]',
        size === 'sm' ? 'min-w-[1.25rem] px-1 py-0.5 text-[11px] leading-none' : 'min-w-[1.5rem] px-1.5 py-1 text-xs leading-none',
        className,
      )}
      {...props}
    >
      {children}
    </kbd>
  );
}
