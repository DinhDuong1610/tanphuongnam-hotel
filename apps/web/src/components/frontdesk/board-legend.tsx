'use client';

import { useTranslations } from 'next-intl';
import type { BoardResponse } from '@tpn/contracts';
import { StatusBadge } from '@tpn/ui';
import { BOARD_LEGEND_ORDER } from './board-layout';

export interface BoardLegendProps {
  counters?: BoardResponse['counters'];
  locale: 'vi' | 'en';
}

export function BoardLegend({ counters, locale }: BoardLegendProps) {
  const t = useTranslations('frontdesk.legend');

  return (
    <section
      aria-label={t('ariaLabel')}
      data-testid="board-legend"
      className="flex flex-wrap items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 shadow-[var(--shadow-xs)]"
    >
      {BOARD_LEGEND_ORDER.map((status) => (
        <StatusBadge
          key={status}
          status={status}
          count={counters ? counters[status] : undefined}
          locale={locale}
          size="sm"
          data-testid={`legend-item-${status}`}
        />
      ))}
    </section>
  );
}
