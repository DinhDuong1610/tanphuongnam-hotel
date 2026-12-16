'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import type { CatalogResponse, Reservation } from '@tpn/contracts';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Select,
  type SelectOption,
  formatDisplayDate,
  toast,
} from '@tpn/ui';
import { AlertCircle, CheckCircle2, DoorOpen, Sparkles } from 'lucide-react';
import { isApiClientError, useAssignRoom, useAutoAssign, useAvailability } from '@/lib/api';
import { getRoomStatusBadgeVariant } from './reservation-detail-helpers';

export interface ReservationAssignTabProps {
  reservation: Reservation;
  catalog: CatalogResponse;
}

function RoomAssignmentRow({
  reservationId,
  slot,
  slotIndex,
  catalog,
  onError,
}: {
  reservationId: string;
  slot: Reservation['rooms'][number];
  slotIndex: number;
  catalog: CatalogResponse;
  onError: (msg: string | null) => void;
}) {
  const t = useTranslations('reservations.detail');
  const assignMutation = useAssignRoom(reservationId);

  const fromIso = slot.arrivalAt.slice(0, 10);
  const toIso = slot.departureAt.slice(0, 10);
  const effectiveTo = toIso < fromIso ? fromIso : toIso;

  const canAssign = slot.status === 'TENTATIVE' || slot.status === 'CONFIRMED';

  const availabilityQuery = useAvailability(fromIso, effectiveTo, slot.roomClassId, {
    enabled: canAssign,
  });

  const [draftRoomId, setDraftRoomId] = React.useState<string | null | undefined>(undefined);
  const selectedRoomId = draftRoomId !== undefined ? draftRoomId : slot.roomId;

  const roomOptions = React.useMemo<SelectOption[]>(() => {
    const freeList = availabilityQuery.data?.freeRooms ?? [];
    const options: SelectOption[] = freeList
      .filter((room) => {
        const meta = catalog.rooms.find((r) => r.id === room.roomId);
        return !meta?.hidden;
      })
      .map((room) => {
        const meta = catalog.rooms.find((r) => r.id === room.roomId);
        return {
          value: room.roomId,
          label: `${t('header.roomLabelPrefix')} ${room.number}`,
          description: `Tầng ${room.floor}${meta?.area ? ` · ${meta.area}` : ''}`,
          keywords: `${room.number} ${room.floor}`,
        };
      });

    // Keep currently assigned room selectable/visible in options if assigned
    if (slot.roomId && slot.roomNumber && !options.some((o) => o.value === slot.roomId)) {
      options.unshift({
        value: slot.roomId,
        label: `${t('header.roomLabelPrefix')} ${slot.roomNumber}`,
      });
    }
    return options;
  }, [availabilityQuery.data?.freeRooms, catalog.rooms, slot.roomId, slot.roomNumber, t]);

  const handleAssign = async () => {
    if (!selectedRoomId) return;
    onError(null);
    try {
      const updated = await assignMutation.mutateAsync({
        rid: slot.id,
        roomId: selectedRoomId,
      });
      const updatedSlot = updated.rooms.find((r) => r.id === slot.id);
      setDraftRoomId(undefined);
      toast({
        title: t('assign.assignSuccess', {
          room: updatedSlot?.roomNumber ?? '',
        }),
        variant: 'success',
      });
    } catch (err) {
      const msg = isApiClientError(err) ? err.message : t('assign.overlapErrorTitle');
      onError(msg);
      toast({
        title: isApiClientError(err) && err.status === 409 ? t('assign.overlapErrorTitle') : msg,
        description: msg,
        variant: 'danger',
      });
    }
  };

  return (
    <tr
      data-testid={`assign-row-${slot.id}`}
      className="border-b border-[var(--color-border-subtle)] last:border-b-0"
    >
      <td className="px-3 py-2.5 text-[var(--text-sm)] font-medium">#{slotIndex + 1}</td>
      <td className="px-3 py-2.5">
        <Badge variant="outline" className="font-[var(--font-mono)]">
          {slot.roomClassCode}
        </Badge>
      </td>
      <td className="px-3 py-2.5 font-[var(--font-mono)] text-xs tabular-nums whitespace-nowrap">
        {formatDisplayDate(slot.arrivalAt)} – {formatDisplayDate(slot.departureAt)}
      </td>
      <td className="px-3 py-2.5">
        {slot.roomNumber ? (
          <Badge variant="success" className="font-[var(--font-mono)]">
            {slot.roomNumber}
          </Badge>
        ) : (
          <Badge variant="warning">{t('assign.unassignedBadge')}</Badge>
        )}
      </td>
      <td className="px-3 py-2.5">
        <Badge variant={getRoomStatusBadgeVariant(slot.status)} size="sm">
          {t(`statuses.${slot.status}`)}
        </Badge>
      </td>
      <td className="px-3 py-2.5">
        {canAssign ? (
          <div className="flex flex-wrap items-center gap-2">
            <div className="min-w-[200px] flex-1">
              <Select
                aria-label={`${t('assign.roomCol')} #${slotIndex + 1}`}
                options={roomOptions}
                value={selectedRoomId}
                onValueChange={(next) => setDraftRoomId(next)}
                placeholder={t('assign.selectRoomPlaceholder')}
                emptyMessage={t('assign.noFreeRooms')}
                loading={availabilityQuery.isLoading}
                searchable
                size="sm"
              />
            </div>
            <Button
              type="button"
              size="sm"
              variant="primary"
              disabled={!selectedRoomId || selectedRoomId === slot.roomId}
              loading={assignMutation.isPending}
              onClick={() => void handleAssign()}
              data-testid={`assign-submit-${slotIndex}`}
            >
              {assignMutation.isPending ? t('actions.assigning') : t('actions.assignRoom')}
            </Button>
          </div>
        ) : (
          <span className="text-xs text-[var(--color-text-muted)]">—</span>
        )}
      </td>
    </tr>
  );
}

export function ReservationAssignTab({ reservation, catalog }: ReservationAssignTabProps) {
  const t = useTranslations('reservations.detail');
  const autoAssignMutation = useAutoAssign(reservation.id);
  const [assignError, setAssignError] = React.useState<string | null>(null);

  const unassignedActiveRooms = reservation.rooms.filter(
    (rm) => !rm.roomId && (rm.status === 'TENTATIVE' || rm.status === 'CONFIRMED'),
  );
  const assignedActiveRooms = reservation.rooms.filter(
    (rm) => Boolean(rm.roomId) && rm.status !== 'CANCELLED',
  );

  const handleAutoAssign = async () => {
    setAssignError(null);
    try {
      await autoAssignMutation.mutateAsync();
      toast({
        title: t('assign.autoAssignSuccess'),
        variant: 'success',
      });
    } catch (err) {
      const msg = isApiClientError(err) ? err.message : t('assign.overlapErrorTitle');
      setAssignError(msg);
      toast({
        title: msg,
        variant: 'danger',
      });
    }
  };

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-[var(--text-md)]">
              <DoorOpen className="h-4 w-4 text-[var(--color-brand)]" aria-hidden="true" />
              <span>{t('assign.title')}</span>
              <Badge variant={unassignedActiveRooms.length > 0 ? 'warning' : 'success'}>
                {t('header.totalRoomsCount', {
                  assigned: assignedActiveRooms.length,
                  total: reservation.rooms.filter((r) => r.status !== 'CANCELLED').length,
                })}
              </Badge>
            </CardTitle>
            <CardDescription>{t('assign.description')}</CardDescription>
          </div>

          {unassignedActiveRooms.length > 0 ? (
            <Button
              type="button"
              variant="primary"
              size="sm"
              loading={autoAssignMutation.isPending}
              onClick={() => void handleAutoAssign()}
              leftIcon={<Sparkles className="h-3.5 w-3.5" aria-hidden="true" />}
              data-testid="auto-assign-button"
            >
              {autoAssignMutation.isPending ? t('actions.autoAssigning') : t('actions.autoAssign')}
            </Button>
          ) : null}
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        {assignError ? (
          <div
            role="alert"
            data-testid="assign-error-banner"
            className="flex items-start gap-2 rounded-[var(--radius-sm)] border border-[var(--color-danger-200)] bg-[var(--color-danger-50)] px-3 py-2.5 text-[var(--text-sm)] font-medium text-[var(--color-danger-700)]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{assignError}</span>
          </div>
        ) : null}

        {unassignedActiveRooms.length === 0 && reservation.rooms.length > 0 ? (
          <div
            data-testid="all-assigned-banner"
            className="flex items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--color-success-200)] bg-[var(--color-success-50)] px-3 py-2 text-[var(--text-sm)] font-medium text-[var(--color-success-700)]"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('assign.allAssignedTitle')} — {t('assign.allAssignedDesc')}</span>
          </div>
        ) : null}

        {reservation.rooms.length === 0 ? (
          <EmptyState
            icon={<DoorOpen className="h-5 w-5" />}
            title={t('assign.allAssignedTitle')}
            description={t('assign.allAssignedDesc')}
          />
        ) : (
          <div className="overflow-x-auto rounded-[var(--radius-md)] border border-[var(--color-border)]">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[var(--color-border)] bg-[var(--color-surface-muted)] text-xs font-semibold uppercase tracking-wide text-[var(--color-text-secondary)]">
                  <th scope="col" className="px-3 py-2">{t('assign.roomCol')}</th>
                  <th scope="col" className="px-3 py-2">{t('assign.classCol')}</th>
                  <th scope="col" className="px-3 py-2">{t('assign.datesCol')}</th>
                  <th scope="col" className="px-3 py-2">{t('assign.assignedRoomCol')}</th>
                  <th scope="col" className="px-3 py-2">{t('assign.statusCol')}</th>
                  <th scope="col" className="px-3 py-2">{t('assign.actionCol')}</th>
                </tr>
              </thead>
              <tbody>
                {reservation.rooms.map((slot, idx) => (
                  <RoomAssignmentRow
                    key={slot.id}
                    reservationId={reservation.id}
                    slot={slot}
                    slotIndex={idx}
                    catalog={catalog}
                    onError={setAssignError}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
