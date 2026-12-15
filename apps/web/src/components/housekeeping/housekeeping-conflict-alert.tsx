'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Badge, Button } from '@tpn/ui';
import { AlertTriangle, ExternalLink, X } from 'lucide-react';
import type { HousekeepingConflictReservation, HousekeepingRoomData } from '@/lib/api';

export interface HousekeepingErrorModel {
  message: string;
  reservations: HousekeepingConflictReservation[];
}

export interface HousekeepingConflictAlertProps {
  error: HousekeepingErrorModel;
  roomById: ReadonlyMap<string, HousekeepingRoomData>;
  onDismiss?: () => void;
  testId?: string;
}

export function HousekeepingConflictAlert({
  error,
  roomById,
  onDismiss,
  testId = 'hk-conflict-alert',
}: HousekeepingConflictAlertProps) {
  const t = useTranslations('housekeeping.conflict');
  const tCommon = useTranslations('common');

  return (
    <div
      role="alert"
      data-testid={testId}
      className="space-y-2.5 rounded-[var(--radius-md)] border border-[var(--color-danger-200)] bg-[var(--color-danger-50)] p-3.5 text-[var(--text-sm)] text-[var(--color-danger-800)]"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-danger-600)]" aria-hidden="true" />
          <div className="space-y-0.5">
            <div className="font-semibold text-[var(--color-danger-900)]">
              {error.reservations.length > 0 ? t('title') : error.message}
            </div>
            {error.reservations.length > 0 ? (
              <div className="text-xs text-[var(--color-danger-700)]">{error.message}</div>
            ) : null}
          </div>
        </div>
        {onDismiss ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onDismiss}
            aria-label={tCommon('close')}
            className="min-h-[44px] min-w-[44px] shrink-0 text-[var(--color-danger-700)] hover:bg-[var(--color-danger-100)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        ) : null}
      </div>

      {error.reservations.length > 0 ? (
        <div className="space-y-1.5 pl-6">
          <p className="text-xs font-medium text-[var(--color-danger-800)]">
            {t('reservationsListLabel')}
          </p>
          <ul className="flex flex-wrap gap-2" data-testid={`${testId}-reservations`}>
            {error.reservations.map((item) => {
              const room = item.roomId ? roomById.get(item.roomId) : undefined;
              return (
                <li
                  key={item.reservationRoomId}
                  className="inline-flex items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--color-danger-200)] bg-[var(--color-surface)] px-2.5 py-1 text-xs"
                >
                  {room ? (
                    <Badge variant="outline" size="sm" className="font-[var(--font-mono)]">
                      {t('roomPrefix', { room: room.number })}
                    </Badge>
                  ) : null}
                  <span className="font-[var(--font-mono)] font-bold text-[var(--color-text)]">
                    {item.code}
                  </span>
                  <Link
                    href={`/reservations/${item.reservationId}`}
                    className="inline-flex min-h-[44px] items-center gap-1 font-medium text-[var(--color-brand-700)] underline-offset-2 hover:underline"
                  >
                    <span>{t('openReservation', { code: item.code })}</span>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
