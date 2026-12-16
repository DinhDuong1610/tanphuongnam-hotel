'use client';

import * as React from 'react';
import { Minus, Plus } from 'lucide-react';
import { cn } from '../lib/cn.js';
import { formatVnd, parseVnd } from '../lib/money.js';

export type ControlSize = 'sm' | 'md' | 'lg';

const sizeClasses: Record<ControlSize, string> = {
  sm: 'h-7 max-xl:min-h-[44px] px-2 text-[var(--text-sm)]',
  md: 'h-8 max-xl:min-h-[44px] px-2.5 text-[var(--text-base)]',
  lg: 'h-9 max-xl:min-h-[44px] px-3 text-[var(--text-md)]',
};

const baseInputClasses = [
  'w-full rounded-[var(--radius-sm)] border border-[var(--color-border-strong)] bg-[var(--color-surface)]',
  'text-[var(--color-text)] placeholder:text-[var(--color-text-placeholder)]',
  'transition-colors shadow-[var(--shadow-xs)]',
  'focus-visible:outline-none focus-visible:border-[var(--color-brand)] focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)]',
  'disabled:cursor-not-allowed disabled:bg-[var(--color-surface-subtle)] disabled:text-[var(--color-text-muted)]',
  'read-only:bg-[var(--color-surface-muted)]',
].join(' ');

export interface InputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'size'> {
  size?: ControlSize;
  error?: boolean;
  leftAddon?: React.ReactNode;
  rightAddon?: React.ReactNode;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, size = 'md', error = false, leftAddon, rightAddon, ...props }, ref) => {
    const errorClass = error
      ? 'border-[var(--color-danger-600)] focus-visible:border-[var(--color-danger-600)] focus-visible:ring-[rgba(220,38,38,0.22)]'
      : '';

    if (!leftAddon && !rightAddon) {
      return (
        <input
          ref={ref}
          aria-invalid={error || undefined}
          className={cn(baseInputClasses, sizeClasses[size], errorClass, className)}
          {...props}
        />
      );
    }

    return (
      <div className={cn('relative flex items-center w-full')}>
        {leftAddon ? (
          <span className="pointer-events-none absolute left-2.5 flex items-center text-[var(--color-text-muted)]">
            {leftAddon}
          </span>
        ) : null}
        <input
          ref={ref}
          aria-invalid={error || undefined}
          className={cn(
            baseInputClasses,
            sizeClasses[size],
            errorClass,
            leftAddon ? 'pl-8' : '',
            rightAddon ? 'pr-9 max-xl:pr-12' : '',
            className,
          )}
          {...props}
        />
        {rightAddon ? (
          <span className="absolute right-2.5 max-xl:right-0.5 flex items-center text-xs font-medium text-[var(--color-text-muted)]">
            {rightAddon}
          </span>
        ) : null}
      </div>
    );
  },
);
Input.displayName = 'Input';

/* ---------- NumberInput ---------- */
export interface NumberInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'size' | 'value' | 'defaultValue' | 'onChange'> {
  value?: number | null;
  defaultValue?: number | null;
  onValueChange?: (value: number | null) => void;
  size?: ControlSize;
  error?: boolean;
  min?: number;
  max?: number;
  step?: number;
  allowDecimal?: boolean;
  allowNegative?: boolean;
  showSteppers?: boolean;
}

function clampNumber(val: number, min?: number, max?: number): number {
  let next = val;
  if (min !== undefined && next < min) next = min;
  if (max !== undefined && next > max) next = max;
  return next;
}

export const NumberInput = React.forwardRef<HTMLInputElement, NumberInputProps>(
  (
    {
      value,
      defaultValue = null,
      onValueChange,
      size = 'md',
      error = false,
      min,
      max,
      step = 1,
      allowDecimal = false,
      allowNegative = false,
      showSteppers = false,
      disabled,
      readOnly,
      className,
      onBlur,
      ...props
    },
    ref,
  ) => {
    const isControlled = value !== undefined;
    const [uncontrolled, setUncontrolled] = React.useState<number | null>(defaultValue);
    const currentValue = isControlled ? value : uncontrolled;
    const [draft, setDraft] = React.useState<string>(() =>
      currentValue !== null && currentValue !== undefined ? String(currentValue) : '',
    );
    const [focused, setFocused] = React.useState(false);

    const displayValue = focused
      ? draft
      : currentValue !== null && currentValue !== undefined
        ? String(currentValue)
        : '';

    const commit = (next: number | null) => {
      if (!isControlled) {
        setUncontrolled(next);
      }
      onValueChange?.(next);
    };

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const raw = e.target.value;
      const pattern = allowDecimal
        ? allowNegative
          ? /^-?\d*(\.\d*)?$/
          : /^\d*(\.\d*)?$/
        : allowNegative
          ? /^-?\d*$/
          : /^\d*$/;
      if (!pattern.test(raw)) {
        return;
      }
      setDraft(raw);
      if (raw === '' || raw === '-' || raw === '.') {
        commit(null);
        return;
      }
      const parsed = allowDecimal ? Number.parseFloat(raw) : Number.parseInt(raw, 10);
      if (Number.isFinite(parsed)) {
        commit(parsed);
      }
    };

    const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
      setFocused(false);
      if (currentValue !== null && currentValue !== undefined) {
        const clamped = clampNumber(currentValue, min, max);
        if (clamped !== currentValue) {
          commit(clamped);
        }
        setDraft(String(clamped));
      } else {
        setDraft('');
      }
      onBlur?.(e);
    };

    const adjustBy = (delta: number) => {
      if (disabled || readOnly) return;
      const base = currentValue ?? 0;
      const next = clampNumber(base + delta, min, max);
      commit(next);
      setDraft(String(next));
    };

    if (!showSteppers) {
      return (
        <Input
          ref={ref}
          type="text"
          inputMode={allowDecimal ? 'decimal' : 'numeric'}
          size={size}
          error={error}
          disabled={disabled}
          readOnly={readOnly}
          value={displayValue}
          onFocus={(e) => {
            setFocused(true);
            setDraft(currentValue !== null && currentValue !== undefined ? String(currentValue) : '');
            props.onFocus?.(e);
          }}
          onChange={handleChange}
          onBlur={handleBlur}
          className={cn('tabular-nums text-right', className)}
          {...props}
        />
      );
    }

    return (
      <div className={cn('inline-flex items-center w-full', className)}>
        <button
          type="button"
          tabIndex={-1}
          aria-label="Giảm"
          disabled={Boolean(disabled || readOnly || (min !== undefined && (currentValue ?? 0) <= min))}
          onClick={() => adjustBy(-step)}
          className={cn(
            'inline-flex items-center justify-center rounded-l-[var(--radius-sm)] border border-r-0 border-[var(--color-border-strong)] bg-[var(--color-surface-muted)] px-2 text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-hover)] disabled:opacity-50 max-xl:min-h-[44px] max-xl:min-w-[44px]',
            size === 'sm' ? 'h-7' : size === 'lg' ? 'h-9' : 'h-8',
          )}
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <Input
          ref={ref}
          type="text"
          inputMode={allowDecimal ? 'decimal' : 'numeric'}
          size={size}
          error={error}
          disabled={disabled}
          readOnly={readOnly}
          value={displayValue}
          onFocus={(e) => {
            setFocused(true);
            setDraft(currentValue !== null && currentValue !== undefined ? String(currentValue) : '');
            props.onFocus?.(e);
          }}
          onChange={handleChange}
          onBlur={handleBlur}
          className="rounded-none tabular-nums text-center"
          {...props}
        />
        <button
          type="button"
          tabIndex={-1}
          aria-label="Tăng"
          disabled={Boolean(disabled || readOnly || (max !== undefined && (currentValue ?? 0) >= max))}
          onClick={() => adjustBy(step)}
          className={cn(
            'inline-flex items-center justify-center rounded-r-[var(--radius-sm)] border border-l-0 border-[var(--color-border-strong)] bg-[var(--color-surface-muted)] px-2 text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-hover)] disabled:opacity-50 max-xl:min-h-[44px] max-xl:min-w-[44px]',
            size === 'sm' ? 'h-7' : size === 'lg' ? 'h-9' : 'h-8',
          )}
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  },
);
NumberInput.displayName = 'NumberInput';

/* ---------- MoneyInput (integer VND by default: formats 1.090.000, emits integer VND) ---------- */
export interface MoneyInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'size' | 'value' | 'defaultValue' | 'onChange'> {
  value?: number | null;
  defaultValue?: number | null;
  onValueChange?: (value: number | null) => void;
  currency?: 'VND' | 'USD';
  showCurrencyLabel?: boolean;
  allowNegative?: boolean;
  min?: number;
  max?: number;
  size?: ControlSize;
  error?: boolean;
}

export const MoneyInput = React.forwardRef<HTMLInputElement, MoneyInputProps>(
  (
    {
      value,
      defaultValue = null,
      onValueChange,
      currency = 'VND',
      showCurrencyLabel = true,
      allowNegative = false,
      min,
      max,
      size = 'md',
      error = false,
      className,
      onBlur,
      ...props
    },
    ref,
  ) => {
    const isControlled = value !== undefined;
    const [uncontrolled, setUncontrolled] = React.useState<number | null>(defaultValue);
    const currentValue = isControlled ? value : uncontrolled;
    const inputRef = React.useRef<HTMLInputElement | null>(null);

    const setMergedRef = (node: HTMLInputElement | null) => {
      inputRef.current = node;
      if (typeof ref === 'function') {
        ref(node);
      } else if (ref) {
        ref.current = node;
      }
    };

    const displayValue = React.useMemo(() => {
      if (currentValue === null || currentValue === undefined) {
        return '';
      }
      if (currency === 'VND') {
        return formatVnd(currentValue);
      }
      return currentValue.toFixed(2);
    }, [currentValue, currency]);

    const [usdDraft, setUsdDraft] = React.useState<string>(() => displayValue);
    const [isEditingUsd, setIsEditingUsd] = React.useState(false);

    const commit = (next: number | null) => {
      if (!isControlled) {
        setUncontrolled(next);
      }
      onValueChange?.(next);
    };

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const raw = e.target.value;

      if (currency === 'USD') {
        const usdPattern = allowNegative ? /^-?\d*(\.\d{0,2})?$/ : /^\d*(\.\d{0,2})?$/;
        if (!usdPattern.test(raw)) return;
        setUsdDraft(raw);
        if (raw === '' || raw === '-' || raw === '.') {
          commit(null);
          return;
        }
        const parsed = Number.parseFloat(raw);
        commit(Number.isFinite(parsed) ? parsed : null);
        return;
      }

      // VND integer handling with caret preservation across dot separators
      const selectionStart = e.target.selectionStart ?? raw.length;
      const digitsBeforeCaret = raw.slice(0, selectionStart).replace(/[^\d]/g, '').length;
      const hadLeadingMinus = allowNegative && raw.trim().startsWith('-');

      if (raw.trim() === '' || (hadLeadingMinus && raw.trim() === '-')) {
        commit(null);
        return;
      }

      const parsed = parseVnd(raw, { allowNegative });
      commit(parsed);

      const nextFormatted = parsed !== null ? formatVnd(parsed) : '';
      if (typeof window !== 'undefined' && inputRef.current) {
        window.requestAnimationFrame(() => {
          const el = inputRef.current;
          if (!el || document.activeElement !== el) return;
          let seenDigits = 0;
          let pos = nextFormatted.length;
          for (let i = 0; i < nextFormatted.length; i += 1) {
            if (seenDigits === digitsBeforeCaret) {
              pos = i;
              break;
            }
            if (/\d/.test(nextFormatted[i] ?? '')) {
              seenDigits += 1;
            }
          }
          el.setSelectionRange(pos, pos);
        });
      }
    };

    const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
      if (currency === 'USD') {
        setIsEditingUsd(false);
      }
      if (currentValue !== null && currentValue !== undefined) {
        const clamped = clampNumber(currentValue, min, max);
        if (clamped !== currentValue) {
          commit(clamped);
        }
      }
      onBlur?.(e);
    };

    return (
      <Input
        ref={setMergedRef}
        type="text"
        inputMode={currency === 'USD' ? 'decimal' : 'numeric'}
        size={size}
        error={error}
        value={currency === 'USD' && isEditingUsd ? usdDraft : displayValue}
        onFocus={(e) => {
          if (currency === 'USD') {
            setIsEditingUsd(true);
            setUsdDraft(currentValue !== null && currentValue !== undefined ? String(currentValue) : '');
          }
          props.onFocus?.(e);
        }}
        onChange={handleChange}
        onBlur={handleBlur}
        rightAddon={
          showCurrencyLabel ? (
            <span className="font-[var(--font-mono)] text-[11px] font-semibold">
              {currency === 'VND' ? '₫' : 'USD'}
            </span>
          ) : undefined
        }
        className={cn(
          'font-[var(--font-mono)] tabular-nums text-right',
          currency === 'USD' && showCurrencyLabel && 'pr-12',
          className,
        )}
        {...props}
      />
    );
  },
);
MoneyInput.displayName = 'MoneyInput';
