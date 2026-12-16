'use client';

import * as React from 'react';
import { Check, Minus } from 'lucide-react';
import { Checkbox as CheckboxPrimitive } from 'radix-ui';
import { cn } from '../lib/cn.js';

export interface CheckboxProps
  extends React.ComponentPropsWithoutRef<typeof CheckboxPrimitive.Root> {
  label?: React.ReactNode;
  description?: React.ReactNode;
  error?: boolean;
}

export const Checkbox = React.forwardRef<
  React.ComponentRef<typeof CheckboxPrimitive.Root>,
  CheckboxProps
>(({ className, label, description, error = false, id, checked, ...props }, ref) => {
  const autoId = React.useId();
  const controlId = id ?? autoId;
  const innerRef = React.useRef<React.ComponentRef<typeof CheckboxPrimitive.Root> | null>(null);

  const setRefs = React.useCallback(
    (node: React.ComponentRef<typeof CheckboxPrimitive.Root> | null) => {
      innerRef.current = node;
      if (typeof ref === 'function') {
        ref(node);
      } else if (ref) {
        ref.current = node;
      }
    },
    [ref],
  );

  const box = (
    <CheckboxPrimitive.Root
      ref={setRefs}
      id={controlId}
      checked={checked}
      aria-invalid={error || undefined}
      className={cn(
        'peer inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[var(--radius-xs)] border transition-colors cursor-pointer',
        'border-[var(--color-border-strong)] bg-[var(--color-surface)] text-white shadow-[var(--shadow-xs)]',
        'data-[state=checked]:border-[var(--color-brand)] data-[state=checked]:bg-[var(--color-brand)]',
        'data-[state=indeterminate]:border-[var(--color-brand)] data-[state=indeterminate]:bg-[var(--color-brand)]',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)] focus-visible:ring-offset-1',
        'disabled:cursor-not-allowed disabled:opacity-50',
        error && 'border-[var(--color-danger-600)]',
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator className="flex items-center justify-center text-current">
        {checked === 'indeterminate' ? (
          <Minus className="h-3 w-3 stroke-[2.5]" />
        ) : (
          <Check className="h-3 w-3 stroke-[2.5]" />
        )}
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );

  if (!label && !description) {
    return (
      <span
        data-touch-wrapper="checkbox"
        onClick={(e) => {
          if (e.target === e.currentTarget && !e.currentTarget.closest('label')) {
            innerRef.current?.click();
          }
        }}
        className={cn(
          'inline-flex shrink-0 items-center justify-center max-xl:min-h-[44px] max-xl:min-w-[44px]',
          props.disabled ? 'cursor-not-allowed' : 'cursor-pointer',
        )}
      >
        {box}
      </span>
    );
  }

  return (
    <div className="inline-flex items-start max-xl:items-center max-xl:min-h-[44px] gap-2">
      <label
        htmlFor={controlId}
        className={cn(
          'inline-flex shrink-0 items-center justify-center pt-0.5 max-xl:pt-0 max-xl:min-h-[44px] max-xl:min-w-[44px]',
          props.disabled ? 'cursor-not-allowed' : 'cursor-pointer',
        )}
      >
        {box}
      </label>
      <div className="flex flex-col leading-tight">
        {label ? (
          <label
            htmlFor={controlId}
            className="cursor-pointer select-none text-[var(--text-base)] font-medium text-[var(--color-text)] peer-disabled:cursor-not-allowed peer-disabled:opacity-50"
          >
            {label}
          </label>
        ) : null}
        {description ? (
          <span className="text-xs text-[var(--color-text-muted)]">{description}</span>
        ) : null}
      </div>
    </div>
  );
});
Checkbox.displayName = 'Checkbox';
