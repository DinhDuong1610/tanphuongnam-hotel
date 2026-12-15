'use client';

import * as React from 'react';
import { Switch as SwitchPrimitive } from 'radix-ui';
import { cn } from '../lib/cn.js';

export interface SwitchProps
  extends React.ComponentPropsWithoutRef<typeof SwitchPrimitive.Root> {
  label?: React.ReactNode;
  description?: React.ReactNode;
  size?: 'sm' | 'md';
}

export const Switch = React.forwardRef<
  React.ComponentRef<typeof SwitchPrimitive.Root>,
  SwitchProps
>(({ className, label, description, size = 'md', id, ...props }, ref) => {
  const autoId = React.useId();
  const controlId = id ?? autoId;

  const track = (
    <SwitchPrimitive.Root
      ref={ref}
      id={controlId}
      className={cn(
        'peer inline-flex shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors',
        'bg-[var(--color-border-strong)] data-[state=checked]:bg-[var(--color-brand)]',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)] focus-visible:ring-offset-1',
        'disabled:cursor-not-allowed disabled:opacity-50',
        size === 'sm' ? 'h-4 w-7' : 'h-5 w-9',
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        className={cn(
          'pointer-events-none block rounded-full bg-white shadow-[var(--shadow-xs)] transition-transform',
          size === 'sm'
            ? 'h-3 w-3 translate-x-0 data-[state=checked]:translate-x-3'
            : 'h-4 w-4 translate-x-0 data-[state=checked]:translate-x-4',
        )}
      />
    </SwitchPrimitive.Root>
  );

  if (!label && !description) {
    return (
      <label
        htmlFor={controlId}
        className={cn(
          'inline-flex shrink-0 items-center justify-center max-xl:min-h-[44px] max-xl:min-w-[44px]',
          props.disabled ? 'cursor-not-allowed' : 'cursor-pointer',
        )}
      >
        {track}
      </label>
    );
  }

  return (
    <div className="inline-flex items-start max-xl:items-center max-xl:min-h-[44px] gap-2.5">
      <label
        htmlFor={controlId}
        className={cn(
          'inline-flex shrink-0 items-center justify-center pt-0.5 max-xl:pt-0 max-xl:min-h-[44px] max-xl:min-w-[44px]',
          props.disabled ? 'cursor-not-allowed' : 'cursor-pointer',
        )}
      >
        {track}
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
Switch.displayName = 'Switch';
