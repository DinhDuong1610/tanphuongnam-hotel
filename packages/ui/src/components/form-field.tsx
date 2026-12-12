import * as React from 'react';
import { cn } from '../lib/cn.js';

export interface FormFieldProps {
  label: string;
  htmlFor?: string;
  required?: boolean;
  hint?: string;
  error?: string;
  className?: string;
  children: React.ReactNode;
}

export function FormField({
  label,
  htmlFor,
  required = false,
  hint,
  error,
  className,
  children,
}: FormFieldProps) {
  const autoId = React.useId();
  const fieldId = htmlFor ?? autoId;
  const hintId = hint ? `${fieldId}-hint` : undefined;
  const errorId = error ? `${fieldId}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(' ') || undefined;

  const enhancedChild = React.isValidElement<Record<string, unknown>>(children)
    ? React.cloneElement(children, {
        ...(children.props.id ? {} : { id: fieldId }),
        ...(describedBy && !children.props['aria-describedby']
          ? { 'aria-describedby': describedBy }
          : {}),
        ...(error && children.props.error === undefined ? { error: true } : {}),
      })
    : children;

  return (
    <div className={cn('flex flex-col gap-1', className)}>
      <label
        htmlFor={fieldId}
        className="inline-flex items-center gap-1 text-[var(--text-sm)] font-medium text-[var(--color-text-secondary)]"
      >
        <span>{label}</span>
        {required ? (
          <span aria-hidden="true" className="text-[var(--color-danger-600)]">
            *
          </span>
        ) : null}
      </label>
      {enhancedChild}
      {error ? (
        <p id={errorId} role="alert" className="text-xs font-medium text-[var(--color-danger-600)]">
          {error}
        </p>
      ) : hint ? (
        <p id={hintId} className="text-xs text-[var(--color-text-muted)]">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
