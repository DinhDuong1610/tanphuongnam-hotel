'use client';

import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import { cn } from '../lib/cn.js';
import { Spinner } from './spinner.js';

export const buttonVariants = cva(
  [
    'inline-flex items-center justify-center gap-1.5 whitespace-nowrap font-medium',
    'rounded-[var(--radius-sm)] border transition-colors select-none cursor-pointer',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)] focus-visible:ring-offset-1',
    'disabled:pointer-events-none disabled:opacity-50',
  ].join(' '),
  {
    variants: {
      variant: {
        primary:
          'border-[var(--color-brand)] bg-[var(--color-brand)] text-[var(--color-brand-foreground)] shadow-[var(--shadow-xs)] hover:bg-[var(--color-brand-hover)] hover:border-[var(--color-brand-hover)]',
        secondary:
          'border-[var(--color-border)] bg-[var(--color-surface-subtle)] text-[var(--color-text)] hover:bg-[var(--color-border-subtle)]',
        outline:
          'border-[var(--color-border-strong)] bg-[var(--color-surface)] text-[var(--color-text)] shadow-[var(--shadow-xs)] hover:bg-[var(--color-surface-hover)]',
        ghost:
          'border-transparent bg-transparent text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text)]',
        danger:
          'border-[var(--color-danger-600)] bg-[var(--color-danger-600)] text-[var(--color-danger-foreground)] shadow-[var(--shadow-xs)] hover:bg-[var(--color-danger-700)] hover:border-[var(--color-danger-700)]',
      },
      size: {
        xs: 'h-6 max-xl:min-h-[44px] max-xl:min-w-[44px] px-2 text-xs',
        sm: 'h-7 max-xl:min-h-[44px] max-xl:min-w-[44px] px-2.5 text-[var(--text-sm)]',
        md: 'h-8 max-xl:min-h-[44px] max-xl:min-w-[44px] px-3 text-[var(--text-base)]',
        lg: 'h-9 max-xl:min-h-[44px] max-xl:min-w-[44px] px-4 text-[var(--text-md)]',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'md',
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant,
      size,
      asChild = false,
      loading = false,
      disabled,
      leftIcon,
      rightIcon,
      type = 'button',
      children,
      ...props
    },
    ref,
  ) => {
    const Comp = asChild ? Slot.Root : 'button';
    const isDisabled = Boolean(disabled || loading);

    if (asChild) {
      return (
        <Comp
          ref={ref}
          className={cn(buttonVariants({ variant, size }), className)}
          aria-busy={loading || undefined}
          {...props}
        >
          {children}
        </Comp>
      );
    }

    return (
      <Comp
        ref={ref}
        type={type}
        disabled={isDisabled}
        aria-busy={loading || undefined}
        className={cn(buttonVariants({ variant, size }), className)}
        {...props}
      >
        {loading ? (
          <Spinner size={size === 'xs' ? 'xs' : 'sm'} className="shrink-0" />
        ) : leftIcon ? (
          <span className="inline-flex shrink-0 items-center">{leftIcon}</span>
        ) : null}
        <span>{children}</span>
        {!loading && rightIcon ? (
          <span className="inline-flex shrink-0 items-center">{rightIcon}</span>
        ) : null}
      </Comp>
    );
  },
);
Button.displayName = 'Button';

const iconSizeClasses: Record<NonNullable<VariantProps<typeof buttonVariants>['size']>, string> = {
  xs: 'h-6 w-6 max-xl:h-[44px] max-xl:w-[44px] p-0',
  sm: 'h-7 w-7 max-xl:h-[44px] max-xl:w-[44px] p-0',
  md: 'h-8 w-8 max-xl:h-[44px] max-xl:w-[44px] p-0',
  lg: 'h-9 w-9 max-xl:h-[44px] max-xl:w-[44px] p-0',
};

export interface IconButtonProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'children'>,
    VariantProps<typeof buttonVariants> {
  'aria-label': string;
  icon: React.ReactNode;
  loading?: boolean;
}

export const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(
  (
    {
      className,
      variant = 'ghost',
      size = 'md',
      loading = false,
      disabled,
      icon,
      type = 'button',
      title,
      ...props
    },
    ref,
  ) => {
    const resolvedSize = size ?? 'md';
    return (
      <button
        ref={ref}
        type={type}
        disabled={Boolean(disabled || loading)}
        aria-busy={loading || undefined}
        title={title ?? props['aria-label']}
        className={cn(
          buttonVariants({ variant, size }),
          iconSizeClasses[resolvedSize],
          className,
        )}
        {...props}
      >
        {loading ? <Spinner size={resolvedSize === 'xs' ? 'xs' : 'sm'} /> : icon}
      </button>
    );
  },
);
IconButton.displayName = 'IconButton';
