'use client';

import { useTranslations } from 'next-intl';
import { Badge, Button, DatePicker, IconButton, cn } from '@tpn/ui';
import { CalendarDays, ChevronLeft, ChevronRight, Inbox } from 'lucide-react';
import type { BoardRangeDays } from '@/lib/api';
import type { BoardSortOption } from './board-layout';

export interface BoardToolbarProps {
  from: string;
  days: BoardRangeDays;
  sortMode: BoardSortOption;
  unassignedCount: number;
  locale: 'vi' | 'en';
  onPrevWindow: () => void;
  onNextWindow: () => void;
  onToday: () => void;
  onFromChange: (nextFrom: string) => void;
  onDaysChange: (nextDays: BoardRangeDays) => void;
  onSortChange: (nextSort: 'class' | 'number') => void;
  onOpenUnassigned: () => void;
}

const RANGE_OPTIONS: readonly { days: BoardRangeDays; labelKey: 'range14' | 'range21' | 'range31' }[] = [
  { days: 14, labelKey: 'range14' },
  { days: 21, labelKey: 'range21' },
  { days: 31, labelKey: 'range31' },
];

export function BoardToolbar({
  from,
  days,
  sortMode,
  unassignedCount,
  locale,
  onPrevWindow,
  onNextWindow,
  onToday,
  onFromChange,
  onDaysChange,
  onSortChange,
  onOpenUnassigned,
}: BoardToolbarProps) {
  const t = useTranslations('frontdesk.toolbar');
  const activeSort = sortMode === 'number' ? 'number' : 'class';

  return (
    <div
      data-testid="board-toolbar"
      className="flex flex-wrap items-center justify-between gap-2.5 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 shadow-[var(--shadow-xs)]"
    >
      {/* Date window navigation */}
      <div className="flex flex-wrap items-center gap-1.5">
        <div className="inline-flex items-center rounded-[var(--radius-sm)] border border-[var(--color-border-strong)] bg-[var(--color-surface)] shadow-[var(--shadow-xs)]">
          <IconButton
            aria-label={t('prevWindow')}
            title={t('prevWindow')}
            data-testid="board-prev-window"
            icon={<ChevronLeft className="h-4 w-4" />}
            variant="ghost"
            size="sm"
            className="rounded-none border-r border-[var(--color-border)]"
            onClick={onPrevWindow}
          />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="board-today"
            className="rounded-none px-2.5 font-semibold"
            leftIcon={
              <CalendarDays className="h-3.5 w-3.5 text-[var(--color-brand)]" aria-hidden="true" />
            }
            onClick={onToday}
          >
            {t('today')}
          </Button>
          <IconButton
            aria-label={t('nextWindow')}
            title={t('nextWindow')}
            data-testid="board-next-window"
            icon={<ChevronRight className="h-4 w-4" />}
            variant="ghost"
            size="sm"
            className="rounded-none border-l border-[var(--color-border)]"
            onClick={onNextWindow}
          />
        </div>

        <div className="w-[144px]">
          <DatePicker
            aria-label={t('startDate')}
            value={from}
            clearable={false}
            size="sm"
            locale={locale}
            onValueChange={(next) => {
              if (next) onFromChange(next);
            }}
          />
        </div>
      </div>

      {/* Range, sort, and unassigned controls */}
      <div className="flex flex-wrap items-center gap-2">
        <div
          role="group"
          aria-label={t('rangeLabel')}
          className="inline-flex items-center rounded-[var(--radius-sm)] border border-[var(--color-border-strong)] bg-[var(--color-surface-muted)] p-0.5"
        >
          {RANGE_OPTIONS.map((opt) => {
            const active = days === opt.days;
            return (
              <button
                key={opt.days}
                type="button"
                data-testid={`range-${opt.days}`}
                aria-pressed={active}
                onClick={() => onDaysChange(opt.days)}
                className={cn(
                  'inline-flex h-6 max-xl:min-h-[44px] max-xl:min-w-[44px] items-center justify-center rounded-[var(--radius-xs)] px-2.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)]',
                  active
                    ? 'bg-[var(--color-surface)] font-semibold text-[var(--color-brand-700)] shadow-[var(--shadow-xs)]'
                    : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text)]',
                )}
              >
                {t(opt.labelKey)}
              </button>
            );
          })}
        </div>

        <div
          role="group"
          aria-label={t('sortLabel')}
          className="inline-flex items-center rounded-[var(--radius-sm)] border border-[var(--color-border-strong)] bg-[var(--color-surface-muted)] p-0.5"
        >
          <button
            type="button"
            data-testid="sort-class"
            aria-pressed={activeSort === 'class'}
            onClick={() => onSortChange('class')}
            className={cn(
              'inline-flex h-6 max-xl:min-h-[44px] max-xl:min-w-[44px] items-center justify-center rounded-[var(--radius-xs)] px-2.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)]',
              activeSort === 'class'
                ? 'bg-[var(--color-surface)] font-semibold text-[var(--color-brand-700)] shadow-[var(--shadow-xs)]'
                : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text)]',
            )}
          >
            {t('sortByClass')}
          </button>
          <button
            type="button"
            data-testid="sort-number"
            aria-pressed={activeSort === 'number'}
            onClick={() => onSortChange('number')}
            className={cn(
              'inline-flex h-6 max-xl:min-h-[44px] max-xl:min-w-[44px] items-center justify-center rounded-[var(--radius-xs)] px-2.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)]',
              activeSort === 'number'
                ? 'bg-[var(--color-surface)] font-semibold text-[var(--color-brand-700)] shadow-[var(--shadow-xs)]'
                : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text)]',
            )}
          >
            {t('sortByNumber')}
          </button>
        </div>

        <Button
          type="button"
          variant={unassignedCount > 0 ? 'outline' : 'ghost'}
          size="sm"
          data-testid="unassigned-trigger"
          leftIcon={<Inbox className="h-3.5 w-3.5 text-[var(--color-text-muted)]" aria-hidden="true" />}
          rightIcon={
            <Badge variant={unassignedCount > 0 ? 'warning' : 'default'} size="sm">
              {unassignedCount}
            </Badge>
          }
          onClick={onOpenUnassigned}
        >
          {t('unassignedButton')}
        </Button>
      </div>
    </div>
  );
}
