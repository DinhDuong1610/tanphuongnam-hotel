'use client';

import { useTranslations } from 'next-intl';
import type { BoardSegment } from '@tpn/contracts';
import {
  BOARD_STATUS_META,
  StatusBadge,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  cn,
  formatDisplayDate,
} from '@tpn/ui';
import { ChevronLeft, ChevronRight, Users } from 'lucide-react';
import type { BoardSegmentLayout } from './board-layout';

export interface BoardSegmentBarProps {
  layout: BoardSegmentLayout;
  roomNumber: string;
  isSelected: boolean;
  locale: 'vi' | 'en';
  onSelect: (segment: BoardSegment) => void;
}

export function BoardSegmentBar({
  layout,
  roomNumber,
  isSelected,
  locale,
  onSelect,
}: BoardSegmentBarProps) {
  const tTooltip = useTranslations('frontdesk.tooltip');
  const tGrid = useTranslations('frontdesk.grid');
  const tCommon = useTranslations('common');

  const { segment, clippedLeft, clippedRight, isDayUse, nights, leftPct, widthPct } = layout;
  const statusMeta = BOARD_STATUS_META[segment.status];
  const arrivalDisplay = formatDisplayDate(segment.arrivalAt);
  const departureDisplay = formatDisplayDate(segment.departureAt);

  return (
    <div
      role="gridcell"
      style={{
        left: `calc(${leftPct}% + ${clippedLeft ? '0px' : '2px'})`,
        width: `calc(${widthPct}% - ${(clippedLeft ? 0 : 2) + (clippedRight ? 0 : 2)}px)`,
      }}
      className={cn(
        'pointer-events-none absolute top-1 bottom-1 max-xl:top-0 max-xl:bottom-0 z-10',
        isSelected && 'z-20',
      )}
    >
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            data-testid={`board-segment-${segment.reservationRoomId}`}
            data-status={segment.status}
            data-code={segment.reservationCode}
            data-room={roomNumber}
            data-selected={isSelected ? 'true' : 'false'}
            data-clipped-left={clippedLeft ? 'true' : 'false'}
            data-clipped-right={clippedRight ? 'true' : 'false'}
            data-day-use={isDayUse ? 'true' : 'false'}
            aria-pressed={isSelected}
            aria-label={`${segment.reservationCode} · ${segment.label} · ${arrivalDisplay} – ${departureDisplay}`}
            onPointerDown={(e) => {
              // Never allow an empty-cell drag to start on top of an existing segment
              e.stopPropagation();
            }}
            onClick={(e) => {
              e.stopPropagation();
              onSelect(segment);
            }}
            className={cn(
              'pointer-events-auto flex h-full w-full items-center gap-1 border px-1.5 text-left text-[11px] font-semibold leading-none transition-shadow cursor-pointer overflow-hidden',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand)] focus-visible:ring-offset-1',
              statusMeta.colorClass,
              clippedLeft ? 'rounded-l-none border-l-2 pl-0.5' : 'rounded-l-[var(--radius-sm)]',
              clippedRight ? 'rounded-r-none border-r-2 pr-0.5' : 'rounded-r-[var(--radius-sm)]',
              isSelected && 'ring-2 ring-[var(--color-brand)] ring-offset-1 shadow-[var(--shadow-sm)]',
            )}
          >
          {clippedLeft ? (
            <>
              <ChevronLeft className="h-3 w-3 shrink-0 opacity-85" aria-hidden="true" />
              <span className="sr-only">{tGrid('continuedBefore')}</span>
            </>
          ) : null}

          {segment.kind === 'GROUP' ? (
            <Users className="h-3 w-3 shrink-0 opacity-85" aria-hidden="true" />
          ) : null}

          <span className="min-w-0 flex-1 truncate">{segment.label}</span>

          {clippedRight ? (
            <>
              <ChevronRight className="h-3 w-3 shrink-0 opacity-85" aria-hidden="true" />
              <span className="sr-only">{tGrid('continuedAfter')}</span>
            </>
          ) : null}
        </button>
      </TooltipTrigger>

      <TooltipContent
        side="top"
        align="start"
        data-testid={`segment-tooltip-${segment.reservationRoomId}`}
        className="max-w-[300px] space-y-1.5 p-2.5 text-xs"
      >
        <div className="flex items-center justify-between gap-2 border-b border-slate-700 pb-1.5">
          <span className="font-[var(--font-mono)] font-bold text-white">
            {segment.reservationCode}
          </span>
          <StatusBadge status={segment.status} locale={locale} size="sm" />
        </div>

        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[11px] leading-snug">
          <dt className="text-slate-300">{tTooltip('guestOrGroup')}:</dt>
          <dd className="font-semibold text-white">{segment.label}</dd>

          {segment.groupName && segment.groupName !== segment.label ? (
            <>
              <dt className="text-slate-300">{tTooltip('group')}:</dt>
              <dd className="text-slate-100">{segment.groupName}</dd>
            </>
          ) : null}

          <dt className="text-slate-300">{tTooltip('stayDates')}:</dt>
          <dd className="font-[var(--font-mono)] tabular-nums text-slate-100">
            {arrivalDisplay} – {departureDisplay}
          </dd>

          <dt className="text-slate-300">{tTooltip('nights')}:</dt>
          <dd className="text-slate-100">
            {isDayUse ? tCommon('dayUse') : tCommon('nightCount', { count: nights })}
          </dd>

          <dt className="text-slate-300">{tTooltip('company')}:</dt>
          <dd className="text-slate-100">{segment.companyName ?? tTooltip('none')}</dd>

          <dt className="text-slate-300">{tTooltip('otaRef')}:</dt>
          <dd className="font-[var(--font-mono)] text-slate-100">
            {segment.otaRef ?? tTooltip('none')}
          </dd>

          <dt className="text-slate-300">{tTooltip('guestsCount')}:</dt>
          <dd className="text-slate-100">
            {tTooltip('adultsChildren', {
              adults: segment.adults,
              children: segment.children,
            })}
          </dd>

          <dt className="text-slate-300">{tTooltip('status')}:</dt>
          <dd className="text-slate-100">
            {locale === 'en' ? statusMeta.labelEn : statusMeta.labelVi}
          </dd>
        </dl>
      </TooltipContent>
    </Tooltip>
    </div>
  );
}
