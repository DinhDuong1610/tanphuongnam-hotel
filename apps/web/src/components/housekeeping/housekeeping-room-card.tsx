'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import {
  Badge,
  Button,
  Checkbox,
  HousekeepingBadge,
  cn,
  formatDisplayDateTime,
} from '@tpn/ui';
import { Clock, SlidersHorizontal, Sparkles, StickyNote, User } from 'lucide-react';
import type { HousekeepingRoomData } from '@/lib/api';
import {
  HK_CARD_ACCENT_CLASSES,
  OCCUPANCY_BADGE_CLASSES,
  isCleanableHkStatus,
} from './housekeeping-helpers';

export interface HousekeepingRoomCardProps {
  room: HousekeepingRoomData;
  selected: boolean;
  locale: 'vi' | 'en';
  isMutating: boolean;
  onToggleSelect: (roomId: string, checked: boolean) => void;
  onQuickClean: (room: HousekeepingRoomData) => void;
  onOpenStatusDialog: (room: HousekeepingRoomData) => void;
}

export function HousekeepingRoomCard({
  room,
  selected,
  locale,
  isMutating,
  onToggleSelect,
  onQuickClean,
  onOpenStatusDialog,
}: HousekeepingRoomCardProps) {
  const t = useTranslations('housekeeping');
  const checkboxId = React.useId();
  const canQuickClean = isCleanableHkStatus(room.hkStatus);
  const trimmedNote = room.note?.trim() ?? '';

  return (
    <article
      data-testid={`hk-room-card-${room.number}`}
      data-room-id={room.roomId}
      data-hk-status={room.hkStatus}
      data-occupancy={room.occupancy}
      className={cn(
        'flex flex-col justify-between gap-2.5 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-3 shadow-[var(--shadow-xs)] transition-all',
        HK_CARD_ACCENT_CLASSES[room.hkStatus],
        selected && 'border-[var(--color-brand)] ring-2 ring-[var(--color-brand)]/25 bg-[var(--color-brand-50)]/20',
      )}
    >
      {/* Top header: 44x44 touch checkbox, room number, class, hk badge */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-1.5">
          <label
            htmlFor={checkboxId}
            className="inline-flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] -ml-2 -mt-2 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-sm)] transition-colors hover:bg-[var(--color-surface-hover)]"
          >
            <Checkbox
              id={checkboxId}
              checked={selected}
              aria-label={t('card.selectRoom', { room: room.number })}
              data-testid={`hk-room-select-${room.number}`}
              onCheckedChange={(val) => onToggleSelect(room.roomId, Boolean(val))}
            />
          </label>
          <div className="min-w-0 pt-0.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-[var(--font-mono)] text-base font-bold leading-none text-[var(--color-text)] tabular-nums">
                {room.number}
              </span>
              {room.isVirtual ? (
                <Badge variant="outline" size="sm">
                  {t('card.virtualBadge')}
                </Badge>
              ) : null}
            </div>
            <div
              className="mt-1 truncate text-xs text-[var(--color-text-secondary)]"
              title={`${room.roomClassCode} — ${room.roomClassName}`}
            >
              <span className="font-[var(--font-mono)] font-semibold">{room.roomClassCode}</span>
              {' · '}
              <span>{room.roomClassName}</span>
            </div>
          </div>
        </div>

        <HousekeepingBadge
          status={room.hkStatus}
          locale={locale}
          size="md"
          data-testid={`hk-room-badge-${room.number}`}
        />
      </div>

      {/* Middle info: occupancy + guest + note + last updated */}
      <div className="space-y-1.5 border-t border-[var(--color-border-subtle)] pt-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            data-testid={`hk-room-occupancy-${room.number}`}
            className={cn(
              'inline-flex items-center rounded-[var(--radius-sm)] border px-2 py-0.5 text-[11px] font-semibold',
              OCCUPANCY_BADGE_CLASSES[room.occupancy],
            )}
          >
            {t(`occupancy.${room.occupancy}`)}
          </span>
          <span className="inline-flex min-w-0 items-center gap-1 text-[var(--color-text)]">
            <User className="h-3.5 w-3.5 shrink-0 text-[var(--color-text-muted)]" aria-hidden="true" />
            <span className={cn('truncate font-medium', !room.guestName && 'text-[var(--color-text-muted)] font-normal')}>
              {room.guestName ?? t('card.noGuest')}
            </span>
          </span>
        </div>

        {trimmedNote ? (
          <div
            data-testid={`hk-room-note-${room.number}`}
            className="flex items-start gap-1.5 rounded-[var(--radius-xs)] bg-[var(--color-surface-muted)] px-2 py-1 text-[11px] text-[var(--color-text-secondary)]"
          >
            <StickyNote className="mt-0.5 h-3 w-3 shrink-0 text-[var(--color-text-muted)]" aria-hidden="true" />
            <span className="line-clamp-2 break-words">{trimmedNote}</span>
          </div>
        ) : null}

        <div
          data-testid={`hk-room-updated-${room.number}`}
          className="flex items-center gap-1 text-[11px] text-[var(--color-text-muted)]"
        >
          <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span className="truncate">
            {room.hkUpdatedAt || room.hkUpdatedBy
              ? t('card.updatedByAt', {
                  user: room.hkUpdatedBy ?? '—',
                  time: room.hkUpdatedAt ? formatDisplayDateTime(room.hkUpdatedAt) : '—',
                })
              : t('card.neverUpdated')}
          </span>
        </div>
      </div>

      {/* Action buttons (touch-friendly >=44px) */}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        {canQuickClean ? (
          <Button
            type="button"
            variant="primary"
            size="md"
            className="min-h-[44px] flex-1"
            disabled={isMutating}
            data-testid={`hk-quick-clean-${room.number}`}
            leftIcon={<Sparkles className="h-4 w-4" aria-hidden="true" />}
            onClick={() => onQuickClean(room)}
          >
            {t('card.quickCleanBtn')}
          </Button>
        ) : null}
        <Button
          type="button"
          variant="outline"
          size="md"
          className="min-h-[44px] flex-1"
          disabled={isMutating}
          data-testid={`hk-edit-status-${room.number}`}
          leftIcon={<SlidersHorizontal className="h-4 w-4" aria-hidden="true" />}
          onClick={() => onOpenStatusDialog(room)}
        >
          {t('card.changeStatusBtn')}
        </Button>
      </div>
    </article>
  );
}
