'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type { BoardSegment, ReservationRoom } from '@tpn/contracts';
import {
  Button,
  IconButton,
  StatusBadge,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  addDaysIso,
  formatDisplayDate,
} from '@tpn/ui';
import {
  ArrowRightLeft,
  BadgeDollarSign,
  Ban,
  CalendarPlus,
  CreditCard,
  LogIn,
  LogOut,
  Pencil,
  RotateCcw,
  Users,
  X,
} from 'lucide-react';
import { StayErrorBanner } from '@/components/stays/stay-error-banner';
import type { StayErrorBannerModel } from '@/components/stays/stay-helpers';
import {
  type BoardRoomItem,
  buildNewReservationUrl,
  extractHotelIsoDate,
} from './board-layout';

export interface SelectedEmptyCell {
  room: BoardRoomItem;
  date: string; // YYYY-MM-DD
}

export interface BoardActionBarProps {
  selectedSegment: BoardSegment | null;
  selectedRoom: BoardRoomItem | null;
  selectedSlot: ReservationRoom | null;
  selectedCell: SelectedEmptyCell | null;
  locale: 'vi' | 'en';
  canCheckIn: boolean;
  canCheckOut: boolean;
  canRestoreCheckIn: boolean;
  canMoveRoom: boolean;
  canUpdateRate: boolean;
  isActionPending?: boolean;
  stayError?: StayErrorBannerModel | null;
  onClear: () => void;
  onCheckIn?: () => void;
  onCheckOut?: () => void;
  onRestoreCheckIn?: () => void;
  onMoveRoom?: () => void;
  onUpdateRate?: () => void;
}

interface DisabledActionConfig {
  key: 'cancelRoom' | 'cancelGroup';
  icon: React.ReactNode;
}

const DISABLED_ACTIONS: readonly DisabledActionConfig[] = [
  { key: 'cancelRoom', icon: <Ban className="h-3.5 w-3.5" aria-hidden="true" /> },
  { key: 'cancelGroup', icon: <Ban className="h-3.5 w-3.5" aria-hidden="true" /> },
];

export function BoardActionBar({
  selectedSegment,
  selectedRoom,
  selectedSlot,
  selectedCell,
  locale,
  canCheckIn,
  canCheckOut,
  canRestoreCheckIn,
  canMoveRoom,
  canUpdateRate,
  isActionPending = false,
  stayError = null,
  onClear,
  onCheckIn,
  onCheckOut,
  onRestoreCheckIn,
  onMoveRoom,
  onUpdateRate,
}: BoardActionBarProps) {
  const t = useTranslations('frontdesk.actions');

  if (!selectedSegment && !selectedCell) {
    return null;
  }

  const targetRoomId = selectedSegment ? selectedSegment.roomId : selectedCell!.room.roomId;
  const fromDate = selectedSegment
    ? extractHotelIsoDate(selectedSegment.arrivalAt)
    : selectedCell!.date;
  const rawToDate = selectedSegment
    ? extractHotelIsoDate(selectedSegment.departureAt)
    : addDaysIso(selectedCell!.date, 1);
  const toDate = rawToDate <= fromDate ? addDaysIso(fromDate, 1) : rawToDate;

  const createIndividualHref = buildNewReservationUrl({
    kind: 'individual',
    roomId: targetRoomId,
    from: fromDate,
    to: toDate,
  });

  const createGroupHref = buildNewReservationUrl({
    kind: 'group',
    roomId: targetRoomId,
    from: fromDate,
    to: toDate,
  });

  const editHref = selectedSegment ? `/reservations/${selectedSegment.reservationId}` : null;
  const isLock = selectedSegment?.status === 'LOCK';
  const displayRoomNumber = selectedSlot?.roomNumber ?? selectedRoom?.number ?? '—';

  return (
    <div
      role="region"
      aria-label={t('barLabel')}
      data-testid="board-action-bar"
      onClick={(e) => e.stopPropagation()}
      className="sticky bottom-2 z-30 flex flex-col gap-2 rounded-[var(--radius-md)] border border-[var(--color-brand-200)] bg-[var(--color-surface)] p-3 shadow-[var(--shadow-lg)]"
    >
      {stayError ? (
        <StayErrorBanner error={stayError} testId="board-stay-error-banner" />
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {selectedSegment ? (
            <>
              <span className="font-semibold text-[var(--color-text)]">
                {t('selectedBooking', {
                  code: selectedSegment.reservationCode,
                  room: displayRoomNumber,
                })}
              </span>
              <span className="text-[var(--color-text-secondary)]">· {selectedSegment.label}</span>
              <span className="font-[var(--font-mono)] tabular-nums text-[var(--color-text-muted)]">
                ({formatDisplayDate(selectedSegment.arrivalAt)} –{' '}
                {formatDisplayDate(selectedSegment.departureAt)})
              </span>
              <StatusBadge status={selectedSegment.status} locale={locale} size="sm" />
            </>
          ) : selectedCell ? (
            <span className="font-semibold text-[var(--color-text)]">
              {t('selectedRange', {
                room: selectedCell.room.number,
                roomClass: selectedCell.room.roomClassCode,
                from: formatDisplayDate(fromDate),
                to: formatDisplayDate(toDate),
              })}
            </span>
          ) : null}
        </div>

        <IconButton
          aria-label={t('clearSelection')}
          title={t('clearSelection')}
          data-testid="action-clear-selection"
          icon={<X className="h-3.5 w-3.5" />}
          variant="ghost"
          size="xs"
          onClick={onClear}
        />
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <Button asChild variant="primary" size="sm" data-testid="action-create-booking">
          <Link href={createIndividualHref}>
            <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('createIndividual')}</span>
          </Link>
        </Button>

        <Button asChild variant="outline" size="sm" data-testid="action-create-group">
          <Link href={createGroupHref}>
            <Users className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('createGroup')}</span>
          </Link>
        </Button>

        {editHref && !isLock ? (
          <Button asChild variant="secondary" size="sm" data-testid="action-edit-booking">
            <Link href={editHref}>
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('editReservation')}</span>
            </Link>
          </Button>
        ) : (
          <Tooltip>
            <TooltipTrigger asChild>
              <span tabIndex={0} className="inline-flex cursor-not-allowed">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled
                  data-testid="action-edit-booking"
                  className="pointer-events-none"
                  leftIcon={<Pencil className="h-3.5 w-3.5" aria-hidden="true" />}
                >
                  {t('editReservation')}
                </Button>
              </span>
            </TooltipTrigger>
            <TooltipContent>{t('comingSoonTooltip')}</TooltipContent>
          </Tooltip>
        )}

        {selectedSegment ? (
          <>
            <div
              className="mx-1 hidden h-5 w-px bg-[var(--color-border)] sm:block"
              aria-hidden="true"
            />

            <Button
              type="button"
              variant={canCheckIn ? 'primary' : 'outline'}
              size="sm"
              disabled={!canCheckIn || isActionPending}
              data-testid="action-checkIn"
              onClick={onCheckIn}
              leftIcon={<LogIn className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              {t('checkIn')}
            </Button>

            <Button
              type="button"
              variant={canCheckOut ? 'primary' : 'outline'}
              size="sm"
              disabled={!canCheckOut || isActionPending}
              data-testid="action-checkOut"
              onClick={onCheckOut}
              leftIcon={<LogOut className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              {t('checkOut')}
            </Button>

            {canRestoreCheckIn ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isActionPending}
                data-testid="action-restoreCheckIn"
                onClick={onRestoreCheckIn}
                leftIcon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                {t('restoreCheckIn')}
              </Button>
            ) : null}

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!canMoveRoom || isActionPending}
              data-testid="action-moveRoom"
              onClick={onMoveRoom}
              leftIcon={<ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              {t('moveRoom')}
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!canUpdateRate || isActionPending}
              data-testid="action-updateRate"
              onClick={onUpdateRate}
              leftIcon={<BadgeDollarSign className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              {t('updateRate')}
            </Button>

            {!isLock ? (
              <Button asChild variant="secondary" size="sm" data-testid="action-payment">
                <Link href={`/payments/${selectedSegment.reservationId}`}>
                  <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t('payment')}</span>
                </Link>
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled
                data-testid="action-payment"
                leftIcon={<CreditCard className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                {t('payment')}
              </Button>
            )}

            {DISABLED_ACTIONS.map((action) => (
              <Tooltip key={action.key}>
                <TooltipTrigger asChild>
                  <span tabIndex={0} className="inline-flex cursor-not-allowed">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled
                      data-testid={`action-${action.key}`}
                      className="pointer-events-none"
                      leftIcon={action.icon}
                    >
                      {t(action.key)}
                    </Button>
                  </span>
                </TooltipTrigger>
                <TooltipContent>{t('comingSoonTooltip')}</TooltipContent>
              </Tooltip>
            ))}
          </>
        ) : null}
      </div>
    </div>
  );
}
