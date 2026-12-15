'use client';

import * as React from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { cn } from '../lib/cn.js';
import { Popover, PopoverContent, PopoverTrigger } from './popover.js';
import { Spinner } from './spinner.js';

export interface SelectOption<TValue extends string = string> {
  value: TValue;
  label: string;
  description?: string;
  keywords?: string;
  disabled?: boolean;
}

export interface SelectProps<TValue extends string = string> {
  id?: string;
  name?: string;
  options: readonly SelectOption<TValue>[];
  value?: TValue | null;
  defaultValue?: TValue | null;
  onValueChange?: (value: TValue | null) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  searchable?: boolean;
  clearable?: boolean;
  disabled?: boolean;
  loading?: boolean;
  error?: boolean;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  'aria-label'?: string;
  'aria-describedby'?: string;
}

function normalizeVietnameseSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

const triggerSizes = {
  sm: 'h-7 max-xl:min-h-[44px] px-2 text-[var(--text-sm)]',
  md: 'h-8 max-xl:min-h-[44px] px-2.5 text-[var(--text-base)]',
  lg: 'h-9 max-xl:min-h-[44px] px-3 text-[var(--text-md)]',
} as const;

export function Select<TValue extends string = string>({
  id,
  name,
  options,
  value,
  defaultValue = null,
  onValueChange,
  placeholder = 'Chọn...',
  searchPlaceholder = 'Tìm kiếm...',
  emptyMessage = 'Không tìm thấy kết quả phù hợp',
  searchable = false,
  clearable = false,
  disabled = false,
  loading = false,
  error = false,
  size = 'md',
  className,
  'aria-label': ariaLabel,
  'aria-describedby': ariaDescribedBy,
}: SelectProps<TValue>) {
  const autoId = React.useId();
  const triggerId = id ?? autoId;
  const listboxId = `${triggerId}-listbox`;

  const isControlled = value !== undefined;
  const [uncontrolled, setUncontrolled] = React.useState<TValue | null>(defaultValue);
  const currentValue = isControlled ? value : uncontrolled;

  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [highlightedIndex, setHighlightedIndex] = React.useState(0);
  const searchInputRef = React.useRef<HTMLInputElement>(null);

  const selectedOption = React.useMemo(
    () => options.find((opt) => opt.value === currentValue) ?? null,
    [options, currentValue],
  );

  const filteredOptions = React.useMemo(() => {
    if (!searchable || !query.trim()) {
      return options;
    }
    const needle = normalizeVietnameseSearch(query);
    return options.filter((opt) => {
      const haystack = normalizeVietnameseSearch(
        `${opt.label} ${opt.value} ${opt.description ?? ''} ${opt.keywords ?? ''}`,
      );
      return haystack.includes(needle);
    });
  }, [options, query, searchable]);

  const commit = (next: TValue | null) => {
    if (!isControlled) {
      setUncontrolled(next);
    }
    onValueChange?.(next);
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (disabled) return;
    setOpen(nextOpen);
    if (nextOpen) {
      setQuery('');
      const selectedIdx = options.findIndex((opt) => opt.value === currentValue && !opt.disabled);
      setHighlightedIndex(selectedIdx >= 0 ? selectedIdx : 0);
      if (searchable) {
        window.requestAnimationFrame(() => searchInputRef.current?.focus());
      }
    }
  };

  const moveHighlight = (direction: 1 | -1) => {
    if (filteredOptions.length === 0) return;
    let next = highlightedIndex;
    for (let step = 0; step < filteredOptions.length; step += 1) {
      next = (next + direction + filteredOptions.length) % filteredOptions.length;
      if (!filteredOptions[next]?.disabled) {
        setHighlightedIndex(next);
        return;
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleOpenChange(true);
      }
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      moveHighlight(1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      moveHighlight(-1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      const firstEnabled = filteredOptions.findIndex((opt) => !opt.disabled);
      if (firstEnabled >= 0) setHighlightedIndex(firstEnabled);
    } else if (e.key === 'End') {
      e.preventDefault();
      for (let i = filteredOptions.length - 1; i >= 0; i -= 1) {
        if (!filteredOptions[i]?.disabled) {
          setHighlightedIndex(i);
          break;
        }
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = filteredOptions[highlightedIndex];
      if (target && !target.disabled) {
        commit(target.value);
        setOpen(false);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
    }
  };

  const showClear = Boolean(clearable && selectedOption && !disabled);

  return (
    <div className={cn('relative inline-flex w-full items-center', className)}>
      {name ? <input type="hidden" name={name} value={currentValue ?? ''} /> : null}
      <Popover open={open} onOpenChange={handleOpenChange}>
        <PopoverTrigger asChild>
          <button
            id={triggerId}
            type="button"
            role="combobox"
            aria-expanded={open}
            aria-controls={listboxId}
            aria-haspopup="listbox"
            aria-label={ariaLabel}
            aria-describedby={ariaDescribedBy}
            aria-invalid={error || undefined}
            disabled={disabled}
            onKeyDown={handleKeyDown}
            className={cn(
              'flex w-full items-center justify-between gap-2 rounded-[var(--radius-sm)] border bg-[var(--color-surface)] text-left transition-colors shadow-[var(--shadow-xs)] cursor-pointer',
              'border-[var(--color-border-strong)] text-[var(--color-text)]',
              'focus-visible:outline-none focus-visible:border-[var(--color-brand)] focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)]',
              'disabled:cursor-not-allowed disabled:bg-[var(--color-surface-subtle)] disabled:text-[var(--color-text-muted)]',
              triggerSizes[size],
              showClear ? 'pr-12 max-xl:pr-20' : 'pr-8',
              error && 'border-[var(--color-danger-600)] focus-visible:border-[var(--color-danger-600)]',
            )}
          >
            <span
              className={cn(
                'truncate',
                !selectedOption && 'text-[var(--color-text-muted)]',
              )}
            >
              {selectedOption ? selectedOption.label : placeholder}
            </span>
          </button>
        </PopoverTrigger>

        <div className="pointer-events-none absolute right-2 flex items-center gap-1 text-[var(--color-text-muted)]">
          {loading ? (
            <Spinner size="xs" />
          ) : (
            <ChevronDown
              className={cn('h-4 w-4 transition-transform', open && 'rotate-180')}
              aria-hidden="true"
            />
          )}
        </div>

        {showClear ? (
          <button
            type="button"
            aria-label="Xóa lựa chọn"
            onClick={(e) => {
              e.stopPropagation();
              commit(null);
            }}
            className="absolute right-7 max-xl:right-8 inline-flex h-5 w-5 max-xl:h-[44px] max-xl:w-[44px] items-center justify-center rounded-[var(--radius-xs)] text-[var(--color-text-muted)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : null}

        <PopoverContent
          align="start"
          className="w-[var(--radix-popover-trigger-width)] min-w-[220px] p-1.5"
          onKeyDown={handleKeyDown}
        >
          {searchable ? (
            <div className="relative mb-1.5">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--color-text-muted)]"
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setHighlightedIndex(0);
                }}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                className="h-8 max-xl:min-h-[44px] w-full rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface-muted)] pl-8 pr-2.5 text-[var(--text-sm)] text-[var(--color-text)] placeholder:text-[var(--color-text-placeholder)] focus-visible:outline-none focus-visible:border-[var(--color-brand)] focus-visible:bg-[var(--color-surface)]"
              />
            </div>
          ) : null}

          <div
            id={listboxId}
            role="listbox"
            className="max-h-64 overflow-y-auto py-0.5"
          >
            {loading ? (
              <div className="flex items-center justify-center gap-2 py-6 text-[var(--text-sm)] text-[var(--color-text-muted)]">
                <Spinner size="sm" />
                <span>Đang tải danh sách...</span>
              </div>
            ) : filteredOptions.length === 0 ? (
              <div className="px-3 py-5 text-center text-[var(--text-sm)] text-[var(--color-text-muted)]">
                {emptyMessage}
              </div>
            ) : (
              filteredOptions.map((opt, idx) => {
                const isSelected = opt.value === currentValue;
                const isHighlighted = idx === highlightedIndex;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    aria-disabled={opt.disabled || undefined}
                    disabled={opt.disabled}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    onClick={() => {
                      if (opt.disabled) return;
                      commit(opt.value);
                      setOpen(false);
                    }}
                    className={cn(
                      'flex w-full max-xl:min-h-[44px] items-center justify-between gap-2 rounded-[var(--radius-sm)] px-2.5 py-1.5 text-left text-[var(--text-base)] transition-colors cursor-pointer',
                      isHighlighted && 'bg-[var(--color-surface-hover)]',
                      isSelected && 'font-medium text-[var(--color-brand-700)]',
                      opt.disabled && 'cursor-not-allowed opacity-45',
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate">{opt.label}</div>
                      {opt.description ? (
                        <div className="truncate text-xs text-[var(--color-text-muted)]">
                          {opt.description}
                        </div>
                      ) : null}
                    </div>
                    {isSelected ? (
                      <Check className="h-4 w-4 shrink-0 text-[var(--color-brand)]" />
                    ) : null}
                  </button>
                );
              })
            )}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
