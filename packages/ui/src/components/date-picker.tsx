'use client';

import * as React from 'react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, Clock, X } from 'lucide-react';
import { cn } from '../lib/cn.js';
import {
  addDaysIso,
  EN_MONTHS,
  EN_WEEKDAYS_SHORT,
  formatDisplayDate,
  formatDisplayDateTime,
  getCalendarGrid,
  parseDisplayDate,
  parseDisplayDateTime,
  todayHotelIso,
  toHotelDayjs,
  toHotelIsoDateTime,
  VI_MONTHS,
  VI_WEEKDAYS_SHORT,
} from '../lib/date.js';
import { Button } from './button.js';
import { Input } from './input.js';
import { Popover, PopoverContent, PopoverTrigger } from './popover.js';

const DEFAULT_FALLBACK_YEAR = 2026;
const DEFAULT_FALLBACK_MONTH = 11; // December (0-indexed)

interface CalendarGridProps {
  year: number;
  monthIndex: number;
  todayIso: string | null;
  selectedIso?: string | null;
  rangeFrom?: string | null;
  rangeTo?: string | null;
  minDate?: string;
  maxDate?: string;
  locale?: 'vi' | 'en';
  onSelectIso: (iso: string) => void;
  onMonthChange?: (year: number, monthIndex: number) => void;
  showHeaderControls?: boolean;
}

function CalendarMonth({
  year,
  monthIndex,
  todayIso,
  selectedIso,
  rangeFrom,
  rangeTo,
  minDate,
  maxDate,
  locale = 'vi',
  onSelectIso,
  onMonthChange,
  showHeaderControls = true,
}: CalendarGridProps) {
  const cells = React.useMemo(
    () => getCalendarGrid(year, monthIndex, todayIso),
    [year, monthIndex, todayIso],
  );
  const weekdays = locale === 'en' ? EN_WEEKDAYS_SHORT : VI_WEEKDAYS_SHORT;
  const months = locale === 'en' ? EN_MONTHS : VI_MONTHS;

  const goPrev = () => {
    if (!onMonthChange) return;
    if (monthIndex === 0) onMonthChange(year - 1, 11);
    else onMonthChange(year, monthIndex - 1);
  };

  const goNext = () => {
    if (!onMonthChange) return;
    if (monthIndex === 11) onMonthChange(year + 1, 0);
    else onMonthChange(year, monthIndex + 1);
  };

  const baseYear = todayIso ? Number.parseInt(todayIso.slice(0, 4), 10) : year;
  const yearOptions = React.useMemo(() => {
    const list: number[] = [];
    for (let y = baseYear - 100; y <= baseYear + 10; y += 1) {
      list.push(y);
    }
    return list;
  }, [baseYear]);

  return (
    <div className="w-[266px] select-none">
      <div className="mb-2 flex items-center justify-between gap-1">
        {showHeaderControls && onMonthChange ? (
          <button
            type="button"
            aria-label={locale === 'en' ? 'Previous month' : 'Tháng trước'}
            onClick={goPrev}
            className="inline-flex h-7 w-7 max-xl:h-[44px] max-xl:w-[44px] items-center justify-center rounded-[var(--radius-sm)] text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-hover)] cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
        ) : (
          <span className="w-7" />
        )}

        {onMonthChange ? (
          <div className="flex items-center gap-1">
            <select
              aria-label={locale === 'en' ? 'Month' : 'Tháng'}
              value={monthIndex}
              onChange={(e) => onMonthChange(year, Number.parseInt(e.target.value, 10))}
              className="h-7 max-xl:min-h-[44px] rounded-[var(--radius-xs)] border border-[var(--color-border)] bg-[var(--color-surface)] px-1.5 text-xs font-semibold text-[var(--color-text)] focus-visible:outline-none focus-visible:border-[var(--color-brand)]"
            >
              {months.map((m, idx) => (
                <option key={m} value={idx}>
                  {m}
                </option>
              ))}
            </select>
            <select
              aria-label={locale === 'en' ? 'Year' : 'Năm'}
              value={year}
              onChange={(e) => onMonthChange(Number.parseInt(e.target.value, 10), monthIndex)}
              className="h-7 max-xl:min-h-[44px] rounded-[var(--radius-xs)] border border-[var(--color-border)] bg-[var(--color-surface)] px-1.5 text-xs font-semibold text-[var(--color-text)] focus-visible:outline-none focus-visible:border-[var(--color-brand)]"
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div className="text-xs font-semibold text-[var(--color-text)]">
            {months[monthIndex]} {year}
          </div>
        )}

        {showHeaderControls && onMonthChange ? (
          <button
            type="button"
            aria-label={locale === 'en' ? 'Next month' : 'Tháng sau'}
            onClick={goNext}
            className="inline-flex h-7 w-7 max-xl:h-[44px] max-xl:w-[44px] items-center justify-center rounded-[var(--radius-sm)] text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-hover)] cursor-pointer"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        ) : (
          <span className="w-7" />
        )}
      </div>

      <div className="grid grid-cols-7 gap-0.5 text-center text-[11px] font-semibold text-[var(--color-text-muted)]">
        {weekdays.map((wd) => (
          <div key={wd} className="py-1">
            {wd}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-0.5">
        {cells.map((cell) => {
          const isDisabled = Boolean(
            (minDate && cell.iso < minDate) || (maxDate && cell.iso > maxDate),
          );
          const isSelected = Boolean(
            selectedIso === cell.iso || rangeFrom === cell.iso || rangeTo === cell.iso,
          );
          const isInRange = Boolean(
            rangeFrom && rangeTo && cell.iso > rangeFrom && cell.iso < rangeTo,
          );

          return (
            <button
              key={cell.iso}
              type="button"
              disabled={isDisabled}
              aria-label={formatDisplayDate(cell.iso)}
              aria-pressed={isSelected}
              onClick={() => onSelectIso(cell.iso)}
              className={cn(
                'flex h-8 max-xl:min-h-[44px] w-full items-center justify-center rounded-[var(--radius-sm)] text-xs tabular-nums transition-colors cursor-pointer',
                !cell.inCurrentMonth && 'text-[var(--color-text-muted)]',
                cell.inCurrentMonth && 'text-[var(--color-text)] hover:bg-[var(--color-surface-hover)]',
                cell.isToday && !isSelected && 'border border-[var(--color-brand)] font-semibold text-[var(--color-brand-700)]',
                isInRange && 'rounded-none bg-[var(--color-brand-50)] text-[var(--color-brand-800)]',
                isSelected &&
                  'bg-[var(--color-brand)] font-semibold text-[var(--color-brand-foreground)] hover:bg-[var(--color-brand-hover)]',
                isDisabled && 'cursor-not-allowed opacity-35 hover:bg-transparent',
              )}
            >
              {cell.day}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ---------- DatePicker (dd/MM/yyyy, emits ISO YYYY-MM-DD) ---------- */
export interface DatePickerProps {
  id?: string;
  name?: string;
  value?: string | null;
  defaultValue?: string | null;
  onValueChange?: (isoDate: string | null) => void;
  minDate?: string;
  maxDate?: string;
  placeholder?: string;
  locale?: 'vi' | 'en';
  size?: 'sm' | 'md' | 'lg';
  clearable?: boolean;
  disabled?: boolean;
  error?: boolean;
  className?: string;
  'aria-label'?: string;
  'aria-describedby'?: string;
}

export function DatePicker({
  id,
  name,
  value,
  defaultValue = null,
  onValueChange,
  minDate,
  maxDate,
  placeholder = 'dd/MM/yyyy',
  locale = 'vi',
  size = 'md',
  clearable = true,
  disabled = false,
  error = false,
  className,
  'aria-label': ariaLabel,
  'aria-describedby': ariaDescribedBy,
}: DatePickerProps) {
  const isControlled = value !== undefined;
  const [uncontrolled, setUncontrolled] = React.useState<string | null>(defaultValue);
  const currentIso = isControlled ? value : uncontrolled;

  const [todayIso, setTodayIso] = React.useState<string | null>(null);
  const [open, setOpen] = React.useState(false);
  const [draft, setDraft] = React.useState(() => formatDisplayDate(currentIso));
  const [isEditing, setIsEditing] = React.useState(false);

  const initialDay = toHotelDayjs(currentIso);
  const [viewYear, setViewYear] = React.useState(initialDay?.year() ?? DEFAULT_FALLBACK_YEAR);
  const [viewMonth, setViewMonth] = React.useState(initialDay?.month() ?? DEFAULT_FALLBACK_MONTH);

  const displayedText = isEditing ? draft : formatDisplayDate(currentIso);

  const commit = (nextIso: string | null) => {
    if (!isControlled) setUncontrolled(nextIso);
    onValueChange?.(nextIso);
    setDraft(formatDisplayDate(nextIso));
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (disabled) return;
    setOpen(nextOpen);
    if (nextOpen) {
      const today = todayHotelIso();
      setTodayIso(today);
      const target = toHotelDayjs(currentIso ?? today);
      if (target) {
        setViewYear(target.year());
        setViewMonth(target.month());
      }
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setDraft(raw);
    const parsed = parseDisplayDate(raw);
    if (parsed) {
      if ((minDate && parsed < minDate) || (maxDate && parsed > maxDate)) {
        return;
      }
      commit(parsed);
      const d = toHotelDayjs(parsed);
      if (d) {
        setViewYear(d.year());
        setViewMonth(d.month());
      }
    }
  };

  const handleBlur = () => {
    setIsEditing(false);
    if (draft.trim() === '' && clearable) {
      commit(null);
      return;
    }
    setDraft(formatDisplayDate(currentIso));
  };

  return (
    <div className={cn('relative inline-flex w-full items-center', className)}>
      {name ? <input type="hidden" name={name} value={currentIso ?? ''} /> : null}
      <Popover open={open} onOpenChange={handleOpenChange}>
        <div className="relative flex w-full items-center">
          <Input
            id={id}
            type="text"
            size={size}
            error={error}
            disabled={disabled}
            placeholder={placeholder}
            aria-label={ariaLabel}
            aria-describedby={ariaDescribedBy}
            value={displayedText}
            onFocus={() => {
              setIsEditing(true);
              setDraft(formatDisplayDate(currentIso));
            }}
            onChange={handleInputChange}
            onBlur={handleBlur}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                handleOpenChange(true);
              }
            }}
            className={cn(
              'font-[var(--font-mono)] tabular-nums',
              clearable && currentIso ? 'pr-14 max-xl:pr-24' : 'pr-9 max-xl:pr-12',
            )}
          />
          {clearable && currentIso && !disabled ? (
            <button
              type="button"
              aria-label={locale === 'en' ? 'Clear date' : 'Xóa ngày'}
              onClick={() => commit(null)}
              className="absolute right-8 max-xl:right-[44px] inline-flex h-5 w-5 max-xl:h-[44px] max-xl:w-[44px] items-center justify-center rounded-[var(--radius-xs)] text-[var(--color-text-muted)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text)] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : null}
          <PopoverTrigger asChild>
            <button
              type="button"
              disabled={disabled}
              aria-label={locale === 'en' ? 'Open calendar' : 'Chọn ngày trên lịch'}
              className="absolute right-1.5 max-xl:right-0 inline-flex h-6 w-6 max-xl:h-[44px] max-xl:w-[44px] items-center justify-center rounded-[var(--radius-xs)] text-[var(--color-text-muted)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text)] disabled:opacity-50 cursor-pointer"
            >
              <CalendarIcon className="h-3.5 w-3.5" />
            </button>
          </PopoverTrigger>
        </div>

        <PopoverContent align="start" className="w-auto p-3">
          <CalendarMonth
            year={viewYear}
            monthIndex={viewMonth}
            todayIso={todayIso}
            selectedIso={currentIso}
            minDate={minDate}
            maxDate={maxDate}
            locale={locale}
            onMonthChange={(y, m) => {
              setViewYear(y);
              setViewMonth(m);
            }}
            onSelectIso={(iso) => {
              commit(iso);
              setOpen(false);
            }}
          />
          <div className="mt-2.5 flex items-center justify-between border-t border-[var(--color-border-subtle)] pt-2">
            <Button
              variant="ghost"
              size="xs"
              onClick={() => {
                const today = todayHotelIso();
                commit(today);
                setOpen(false);
              }}
            >
              {locale === 'en' ? 'Today' : 'Hôm nay'}
            </Button>
            {clearable ? (
              <Button
                variant="ghost"
                size="xs"
                onClick={() => {
                  commit(null);
                  setOpen(false);
                }}
              >
                {locale === 'en' ? 'Clear' : 'Xóa'}
              </Button>
            ) : null}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}

/* ---------- DateRangePicker ---------- */
export interface DateRangeValue {
  from: string | null;
  to: string | null;
}

export interface DateRangePickerProps {
  id?: string;
  value?: DateRangeValue;
  defaultValue?: DateRangeValue;
  onValueChange?: (range: DateRangeValue) => void;
  minDate?: string;
  maxDate?: string;
  presets?: boolean;
  locale?: 'vi' | 'en';
  size?: 'sm' | 'md' | 'lg';
  clearable?: boolean;
  disabled?: boolean;
  error?: boolean;
  placeholder?: string;
  className?: string;
}

const rangeButtonSizes = {
  sm: 'h-7 max-xl:min-h-[44px] px-2 text-[var(--text-sm)]',
  md: 'h-8 max-xl:min-h-[44px] px-2.5 text-[var(--text-base)]',
  lg: 'h-9 max-xl:min-h-[44px] px-3 text-[var(--text-md)]',
} as const;

export function DateRangePicker({
  id,
  value,
  defaultValue = { from: null, to: null },
  onValueChange,
  minDate,
  maxDate,
  presets = true,
  locale = 'vi',
  size = 'md',
  clearable = true,
  disabled = false,
  error = false,
  placeholder = 'Từ ngày – Đến ngày',
  className,
}: DateRangePickerProps) {
  const isControlled = value !== undefined;
  const [uncontrolled, setUncontrolled] = React.useState<DateRangeValue>(defaultValue);
  const currentRange = isControlled ? value : uncontrolled;

  const [todayIso, setTodayIso] = React.useState<string | null>(null);
  const [open, setOpen] = React.useState(false);
  const initialDay = toHotelDayjs(currentRange.from);
  const [viewYear, setViewYear] = React.useState(initialDay?.year() ?? DEFAULT_FALLBACK_YEAR);
  const [viewMonth, setViewMonth] = React.useState(initialDay?.month() ?? DEFAULT_FALLBACK_MONTH);

  const nextMonthYear = viewMonth === 11 ? viewYear + 1 : viewYear;
  const nextMonthIndex = viewMonth === 11 ? 0 : viewMonth + 1;

  const commit = (next: DateRangeValue) => {
    if (!isControlled) setUncontrolled(next);
    onValueChange?.(next);
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (disabled) return;
    setOpen(nextOpen);
    if (nextOpen) {
      const today = todayHotelIso();
      setTodayIso(today);
      const target = toHotelDayjs(currentRange.from ?? today);
      if (target) {
        setViewYear(target.year());
        setViewMonth(target.month());
      }
    }
  };

  const handleSelectDay = (iso: string) => {
    if (!currentRange.from || (currentRange.from && currentRange.to)) {
      commit({ from: iso, to: null });
      return;
    }
    if (iso < currentRange.from) {
      commit({ from: iso, to: currentRange.from });
    } else {
      commit({ from: currentRange.from, to: iso });
      setOpen(false);
    }
  };

  const applyPreset = (days: number) => {
    const start = todayHotelIso();
    const end = addDaysIso(start, days);
    commit({ from: start, to: end });
    setOpen(false);
  };

  const displayLabel = React.useMemo(() => {
    if (!currentRange.from && !currentRange.to) return '';
    const fromText = currentRange.from ? formatDisplayDate(currentRange.from) : '...';
    const toText = currentRange.to ? formatDisplayDate(currentRange.to) : '...';
    return `${fromText} – ${toText}`;
  }, [currentRange]);

  const showClear = Boolean(clearable && (currentRange.from || currentRange.to) && !disabled);

  return (
    <div className={cn('relative inline-flex w-full items-center', className)}>
      <Popover open={open} onOpenChange={handleOpenChange}>
        <PopoverTrigger asChild>
          <button
            id={id}
            type="button"
            disabled={disabled}
            aria-invalid={error || undefined}
            className={cn(
              'flex w-full items-center gap-2 rounded-[var(--radius-sm)] border bg-[var(--color-surface)] text-left transition-colors shadow-[var(--shadow-xs)] cursor-pointer',
              'border-[var(--color-border-strong)] text-[var(--color-text)]',
              'focus-visible:outline-none focus-visible:border-[var(--color-brand)] focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)]',
              'disabled:cursor-not-allowed disabled:bg-[var(--color-surface-subtle)] disabled:text-[var(--color-text-muted)]',
              rangeButtonSizes[size],
              showClear ? 'pr-8 max-xl:pr-12' : 'pr-3',
              error && 'border-[var(--color-danger-600)]',
            )}
          >
            <CalendarIcon className="h-3.5 w-3.5 shrink-0 text-[var(--color-text-muted)]" />
            <span
              className={cn(
                'truncate font-[var(--font-mono)] tabular-nums',
                !displayLabel && 'font-[var(--font-sans)] text-[var(--color-text-muted)]',
              )}
            >
              {displayLabel || placeholder}
            </span>
          </button>
        </PopoverTrigger>

        {showClear ? (
          <button
            type="button"
            aria-label={locale === 'en' ? 'Clear date range' : 'Xóa khoảng ngày'}
            onClick={(e) => {
              e.stopPropagation();
              commit({ from: null, to: null });
            }}
            className="absolute right-2 max-xl:right-0 inline-flex h-5 w-5 max-xl:h-[44px] max-xl:w-[44px] items-center justify-center rounded-[var(--radius-xs)] text-[var(--color-text-muted)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text)] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : null}

        <PopoverContent align="start" className="w-auto max-w-[95vw] p-3">
          <div className="flex flex-col gap-3 md:flex-row">
            {presets ? (
              <div className="flex flex-row flex-wrap gap-1 border-b border-[var(--color-border-subtle)] pb-2 md:w-36 md:flex-col md:border-b-0 md:border-r md:pb-0 md:pr-3">
                <p className="hidden px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--color-text-muted)] md:block">
                  {locale === 'en' ? 'Quick select' : 'Chọn nhanh'}
                </p>
                <Button variant="ghost" size="xs" className="justify-start" onClick={() => applyPreset(1)}>
                  {locale === 'en' ? '1 night (Today)' : '1 đêm (Hôm nay)'}
                </Button>
                <Button variant="ghost" size="xs" className="justify-start" onClick={() => applyPreset(7)}>
                  {locale === 'en' ? '7 nights' : '7 ngày'}
                </Button>
                <Button variant="ghost" size="xs" className="justify-start" onClick={() => applyPreset(14)}>
                  {locale === 'en' ? '2 weeks (14d)' : '2 tuần (14 ngày)'}
                </Button>
                <Button variant="ghost" size="xs" className="justify-start" onClick={() => applyPreset(21)}>
                  {locale === 'en' ? '3 weeks (21d)' : '3 tuần (21 ngày)'}
                </Button>
                <Button variant="ghost" size="xs" className="justify-start" onClick={() => applyPreset(30)}>
                  {locale === 'en' ? '1 month (30d)' : '1 tháng (30 ngày)'}
                </Button>
              </div>
            ) : null}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <CalendarMonth
                year={viewYear}
                monthIndex={viewMonth}
                todayIso={todayIso}
                rangeFrom={currentRange.from}
                rangeTo={currentRange.to}
                minDate={minDate}
                maxDate={maxDate}
                locale={locale}
                onMonthChange={(y, m) => {
                  setViewYear(y);
                  setViewMonth(m);
                }}
                onSelectIso={handleSelectDay}
              />
              <CalendarMonth
                year={nextMonthYear}
                monthIndex={nextMonthIndex}
                todayIso={todayIso}
                rangeFrom={currentRange.from}
                rangeTo={currentRange.to}
                minDate={minDate}
                maxDate={maxDate}
                locale={locale}
                showHeaderControls={false}
                onSelectIso={handleSelectDay}
              />
            </div>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}

/* ---------- DateTimePicker (dd/MM/yyyy HH:mm in Asia/Ho_Chi_Minh) ---------- */
export interface DateTimePickerProps {
  id?: string;
  name?: string;
  value?: string | null;
  defaultValue?: string | null;
  onValueChange?: (isoDateTime: string | null) => void;
  defaultTime?: { hours: number; minutes: number };
  locale?: 'vi' | 'en';
  size?: 'sm' | 'md' | 'lg';
  clearable?: boolean;
  disabled?: boolean;
  error?: boolean;
  placeholder?: string;
  className?: string;
}

export function DateTimePicker({
  id,
  name,
  value,
  defaultValue = null,
  onValueChange,
  defaultTime = { hours: 14, minutes: 0 },
  locale = 'vi',
  size = 'md',
  clearable = true,
  disabled = false,
  error = false,
  placeholder = 'dd/MM/yyyy HH:mm',
  className,
}: DateTimePickerProps) {
  const isControlled = value !== undefined;
  const [uncontrolled, setUncontrolled] = React.useState<string | null>(defaultValue);
  const currentIsoDateTime = isControlled ? value : uncontrolled;

  const [todayIso, setTodayIso] = React.useState<string | null>(null);
  const [open, setOpen] = React.useState(false);
  const [draft, setDraft] = React.useState(() => formatDisplayDateTime(currentIsoDateTime));
  const [isEditing, setIsEditing] = React.useState(false);

  const parsedCurrent = toHotelDayjs(currentIsoDateTime);
  const selectedIsoDate = parsedCurrent ? parsedCurrent.format('YYYY-MM-DD') : null;
  const selectedHour = parsedCurrent ? parsedCurrent.hour() : defaultTime.hours;
  const selectedMinute = parsedCurrent ? parsedCurrent.minute() : defaultTime.minutes;

  const [viewYear, setViewYear] = React.useState(parsedCurrent?.year() ?? DEFAULT_FALLBACK_YEAR);
  const [viewMonth, setViewMonth] = React.useState(
    parsedCurrent?.month() ?? DEFAULT_FALLBACK_MONTH,
  );

  const displayedText = isEditing ? draft : formatDisplayDateTime(currentIsoDateTime);

  const commit = (nextIsoDateTime: string | null) => {
    if (!isControlled) setUncontrolled(nextIsoDateTime);
    onValueChange?.(nextIsoDateTime);
    setDraft(formatDisplayDateTime(nextIsoDateTime));
  };

  const updateDateOrTime = (isoDate: string, hours: number, minutes: number) => {
    const combined = toHotelIsoDateTime(isoDate, hours, minutes);
    if (combined) commit(combined);
  };

  const hoursList = React.useMemo(() => Array.from({ length: 24 }, (_, i) => i), []);
  const minutesList = React.useMemo(() => Array.from({ length: 60 }, (_, i) => i), []);

  return (
    <div className={cn('relative inline-flex w-full items-center', className)}>
      {name ? <input type="hidden" name={name} value={currentIsoDateTime ?? ''} /> : null}
      <Popover
        open={open}
        onOpenChange={(nextOpen) => {
          if (disabled) return;
          setOpen(nextOpen);
          if (nextOpen) {
            const today = todayHotelIso();
            setTodayIso(today);
            const target = toHotelDayjs(currentIsoDateTime ?? today);
            if (target) {
              setViewYear(target.year());
              setViewMonth(target.month());
            }
          }
        }}
      >
        <div className="relative flex w-full items-center">
          <Input
            id={id}
            type="text"
            size={size}
            error={error}
            disabled={disabled}
            placeholder={placeholder}
            value={displayedText}
            onFocus={() => {
              setIsEditing(true);
              setDraft(formatDisplayDateTime(currentIsoDateTime));
            }}
            onChange={(e) => {
              const raw = e.target.value;
              setDraft(raw);
              const parsed = parseDisplayDateTime(raw);
              if (parsed) {
                commit(parsed);
              }
            }}
            onBlur={() => {
              setIsEditing(false);
              if (draft.trim() === '' && clearable) {
                commit(null);
                return;
              }
              setDraft(formatDisplayDateTime(currentIsoDateTime));
            }}
            className={cn(
              'font-[var(--font-mono)] tabular-nums',
              clearable && currentIsoDateTime ? 'pr-14 max-xl:pr-24' : 'pr-9 max-xl:pr-12',
            )}
          />
          {clearable && currentIsoDateTime && !disabled ? (
            <button
              type="button"
              aria-label={locale === 'en' ? 'Clear date and time' : 'Xóa ngày giờ'}
              onClick={() => commit(null)}
              className="absolute right-8 max-xl:right-[44px] inline-flex h-5 w-5 max-xl:h-[44px] max-xl:w-[44px] items-center justify-center rounded-[var(--radius-xs)] text-[var(--color-text-muted)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text)] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : null}
          <PopoverTrigger asChild>
            <button
              type="button"
              disabled={disabled}
              aria-label={locale === 'en' ? 'Open date and time picker' : 'Chọn ngày và giờ'}
              className="absolute right-1.5 max-xl:right-0 inline-flex h-6 w-6 max-xl:h-[44px] max-xl:w-[44px] items-center justify-center rounded-[var(--radius-xs)] text-[var(--color-text-muted)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text)] disabled:opacity-50 cursor-pointer"
            >
              <Clock className="h-3.5 w-3.5" />
            </button>
          </PopoverTrigger>
        </div>

        <PopoverContent align="start" className="w-auto p-3">
          <div className="flex flex-col gap-3 sm:flex-row">
            <CalendarMonth
              year={viewYear}
              monthIndex={viewMonth}
              todayIso={todayIso}
              selectedIso={selectedIsoDate}
              locale={locale}
              onMonthChange={(y, m) => {
                setViewYear(y);
                setViewMonth(m);
              }}
              onSelectIso={(iso) => updateDateOrTime(iso, selectedHour, selectedMinute)}
            />

            <div className="flex flex-col justify-between border-t border-[var(--color-border-subtle)] pt-3 sm:w-36 sm:border-l sm:border-t-0 sm:pl-3 sm:pt-0">
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[var(--color-text-secondary)]">
                  {locale === 'en' ? 'Time (ICT +07)' : 'Giờ (Asia/Ho_Chi_Minh)'}
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    aria-label={locale === 'en' ? 'Hour' : 'Giờ'}
                    value={selectedHour}
                    onChange={(e) =>
                      updateDateOrTime(
                        selectedIsoDate ?? todayIso ?? todayHotelIso(),
                        Number.parseInt(e.target.value, 10),
                        selectedMinute,
                      )
                    }
                    className="h-8 max-xl:min-h-[44px] rounded-[var(--radius-sm)] border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-1.5 font-[var(--font-mono)] text-xs tabular-nums"
                  >
                    {hoursList.map((h) => (
                      <option key={h} value={h}>
                        {String(h).padStart(2, '0')}h
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label={locale === 'en' ? 'Minute' : 'Phút'}
                    value={selectedMinute}
                    onChange={(e) =>
                      updateDateOrTime(
                        selectedIsoDate ?? todayIso ?? todayHotelIso(),
                        selectedHour,
                        Number.parseInt(e.target.value, 10),
                      )
                    }
                    className="h-8 max-xl:min-h-[44px] rounded-[var(--radius-sm)] border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-1.5 font-[var(--font-mono)] text-xs tabular-nums"
                  >
                    {minutesList.map((m) => (
                      <option key={m} value={m}>
                        {String(m).padStart(2, '0')}p
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-wrap gap-1 pt-1">
                  <Button
                    variant="outline"
                    size="xs"
                    onClick={() => updateDateOrTime(selectedIsoDate ?? todayIso ?? todayHotelIso(), 12, 0)}
                  >
                    12:00
                  </Button>
                  <Button
                    variant="outline"
                    size="xs"
                    onClick={() => updateDateOrTime(selectedIsoDate ?? todayIso ?? todayHotelIso(), 14, 0)}
                  >
                    14:00
                  </Button>
                  <Button
                    variant="outline"
                    size="xs"
                    onClick={() => updateDateOrTime(selectedIsoDate ?? todayIso ?? todayHotelIso(), 0, 0)}
                  >
                    00:00
                  </Button>
                </div>
              </div>

              <div className="mt-3 flex justify-end border-t border-[var(--color-border-subtle)] pt-2">
                <Button size="xs" onClick={() => setOpen(false)}>
                  {locale === 'en' ? 'Done' : 'Xong'}
                </Button>
              </div>
            </div>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
