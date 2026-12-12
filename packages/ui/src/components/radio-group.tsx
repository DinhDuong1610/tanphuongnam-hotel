'use client';

import * as React from 'react';
import { RadioGroup as RadioGroupPrimitive } from 'radix-ui';
import { cn } from '../lib/cn.js';

export interface RadioGroupProps
  extends React.ComponentPropsWithoutRef<typeof RadioGroupPrimitive.Root> {
  orientation?: 'horizontal' | 'vertical';
}

export const RadioGroup = React.forwardRef<
  React.ComponentRef<typeof RadioGroupPrimitive.Root>,
  RadioGroupProps
>(({ className, orientation = 'vertical', ...props }, ref) => (
  <RadioGroupPrimitive.Root
    ref={ref}
    orientation={orientation}
    className={cn(
      'flex',
      orientation === 'horizontal' ? 'flex-row flex-wrap items-center gap-4' : 'flex-col gap-2',
      className,
    )}
    {...props}
  />
));
RadioGroup.displayName = 'RadioGroup';

export interface RadioGroupItemProps
  extends React.ComponentPropsWithoutRef<typeof RadioGroupPrimitive.Item> {
  label?: React.ReactNode;
  description?: React.ReactNode;
  error?: boolean;
}

export const RadioGroupItem = React.forwardRef<
  React.ComponentRef<typeof RadioGroupPrimitive.Item>,
  RadioGroupItemProps
>(({ className, label, description, error = false, id, ...props }, ref) => {
  const autoId = React.useId();
  const controlId = id ?? autoId;

  const radio = (
    <RadioGroupPrimitive.Item
      ref={ref}
      id={controlId}
      className={cn(
        'peer inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors cursor-pointer',
        'border-[var(--color-border-strong)] bg-[var(--color-surface)] shadow-[var(--shadow-xs)]',
        'data-[state=checked]:border-[var(--color-brand)]',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)] focus-visible:ring-offset-1',
        'disabled:cursor-not-allowed disabled:opacity-50',
        error && 'border-[var(--color-danger-600)]',
        className,
      )}
      {...props}
    >
      <RadioGroupPrimitive.Indicator className="flex items-center justify-center">
        <span className="h-2 w-2 rounded-full bg-[var(--color-brand)]" />
      </RadioGroupPrimitive.Indicator>
    </RadioGroupPrimitive.Item>
  );

  if (!label && !description) {
    return radio;
  }

  return (
    <div className="inline-flex items-start gap-2">
      <div className="pt-0.5">{radio}</div>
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
RadioGroupItem.displayName = 'RadioGroupItem';
