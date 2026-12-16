'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import type { CatalogResponse, ReservationRoom } from '@tpn/contracts';
import {
  Badge,
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormField,
  Select,
  type SelectOption,
  Switch,
  Textarea,
  formatDisplayDate,
  todayHotelIso,
  toast,
} from '@tpn/ui';
import { AlertCircle, ArrowRightLeft } from 'lucide-react';
import { useAppLocale } from '@/i18n/locale-provider';
import {
  formatApiErrorMessage,
  useAvailability,
  useBoard,
  useMoveRoom,
} from '@/lib/api';
import { extractStayHotelDate } from './stay-helpers';

export interface MoveRoomDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  reservationId: string;
  slot: ReservationRoom | null;
  catalog: CatalogResponse;
  onMoved?: (updated: ReservationRoom) => void;
}

function MoveRoomDialogForm({
  onOpenChange,
  reservationId,
  slot,
  catalog,
  onMoved,
}: {
  onOpenChange: (open: boolean) => void;
  reservationId: string;
  slot: ReservationRoom;
  catalog: CatalogResponse;
  onMoved?: (updated: ReservationRoom) => void;
}) {
  const t = useTranslations('stays.move');
  const tDetail = useTranslations('reservations.detail');
  const tErrors = useTranslations('apiErrors');
  const tCommon = useTranslations('common');
  const { locale } = useAppLocale();

  const moveMutation = useMoveRoom(reservationId);
  const [todayIso] = React.useState(() => todayHotelIso());

  const [targetRoomId, setTargetRoomId] = React.useState<string | null>(null);
  const [allowDifferentClass, setAllowDifferentClass] = React.useState(false);
  const [reason, setReason] = React.useState('');
  const [formError, setFormError] = React.useState<string | null>(null);

  const availFrom = extractStayHotelDate(slot.arrivalAt);
  const rawAvailTo = extractStayHotelDate(slot.departureAt);
  const availTo = rawAvailTo < availFrom ? availFrom : rawAvailTo;

  const availabilityQuery = useAvailability(
    availFrom,
    availTo,
    allowDifferentClass ? undefined : slot.roomClassId,
  );

  const boardQuery = useBoard(todayIso, 14);

  const inHouseOccupiedRoomIds = React.useMemo(() => {
    const occupied = new Set<string>();
    for (const seg of boardQuery.data?.segments ?? []) {
      if (
        (seg.status === 'IN_HOUSE' || seg.status === 'EXP_DEPARTURE') &&
        seg.reservationRoomId !== slot.id
      ) {
        occupied.add(seg.roomId);
      }
    }
    return occupied;
  }, [boardQuery.data?.segments, slot.id]);

  const vacantRoomOptions = React.useMemo<SelectOption[]>(() => {
    const roomMetaById = new Map(catalog.rooms.map((r) => [r.id, r]));
    const freeList = availabilityQuery.data?.freeRooms ?? [];

    return freeList
      .filter((freeRoom) => {
        if (freeRoom.roomId === slot.roomId) return false;
        if (inHouseOccupiedRoomIds.has(freeRoom.roomId)) return false;
        const meta = roomMetaById.get(freeRoom.roomId);
        if (meta?.hidden) return false;
        if (
          meta &&
          (meta.hkStatus === 'OUT_OF_ORDER' ||
            meta.hkStatus === 'REPAIR' ||
            meta.hkStatus === 'LOCKED')
        ) {
          return false;
        }
        return allowDifferentClass || meta?.roomClassId === slot.roomClassId;
      })
      .map((freeRoom) => {
        const meta = roomMetaById.get(freeRoom.roomId);
        return {
          value: freeRoom.roomId,
          label: `${tDetail('header.roomLabelPrefix')} ${freeRoom.number} (${freeRoom.roomClassCode})`,
          description: `Tầng ${freeRoom.floor}${meta?.area ? ` · ${meta.area}` : ''}`,
          keywords: `${freeRoom.number} ${freeRoom.roomClassCode}`,
        };
      });
  }, [
    allowDifferentClass,
    availabilityQuery.data?.freeRooms,
    catalog.rooms,
    inHouseOccupiedRoomIds,
    slot.roomClassId,
    slot.roomId,
    tDetail,
  ]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetRoomId) {
      setFormError(t('targetRequired'));
      return;
    }
    const trimmedReason = reason.trim();
    if (!trimmedReason) {
      setFormError(
        allowDifferentClass ? t('differentClassReasonRequired') : t('reasonRequired'),
      );
      return;
    }

    setFormError(null);
    try {
      const updated = await moveMutation.mutateAsync({
        rid: slot.id,
        input: {
          roomId: targetRoomId,
          reason: trimmedReason,
          allowDifferentClass,
        },
      });
      toast({
        title: t('successToast', { room: updated.roomNumber ?? '' }),
        variant: 'success',
      });
      onOpenChange(false);
      onMoved?.(updated);
    } catch (err) {
      setFormError(
        formatApiErrorMessage(err, tErrors, {
          context: 'move',
          locale,
        }),
      );
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate>
      <DialogBody className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] px-3 py-2 text-xs">
          <span className="font-medium text-[var(--color-text)]">
            {t('currentRoom', {
              room: slot.roomNumber ?? tDetail('header.unassignedSlot'),
              roomClass: slot.roomClassCode,
              dates: `${formatDisplayDate(slot.arrivalAt)} – ${formatDisplayDate(slot.departureAt)}`,
            })}
          </span>
          <Badge variant="outline" size="sm" className="font-[var(--font-mono)]">
            {slot.roomClassCode}
          </Badge>
        </div>

        {formError ? (
          <div
            role="alert"
            data-testid="move-room-error"
            className="flex items-start gap-2 rounded-[var(--radius-sm)] border border-[var(--color-danger-200)] bg-[var(--color-danger-50)] px-3 py-2.5 text-[var(--text-sm)] font-medium text-[var(--color-danger-700)]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{formError}</span>
          </div>
        ) : null}

        <FormField label={t('targetRoomLabel')} htmlFor="move-target-room" required>
          <Select
            id="move-target-room"
            options={vacantRoomOptions}
            value={targetRoomId}
            onValueChange={setTargetRoomId}
            placeholder={t('targetRoomPlaceholder')}
            emptyMessage={t('noVacantRooms')}
            loading={availabilityQuery.isLoading}
            searchable
          />
        </FormField>

        <div className="space-y-2 rounded-[var(--radius-sm)] border border-[var(--color-border-subtle)] p-3">
          <Switch
            id="move-allow-diff-class"
            data-testid="move-allow-diff-class"
            label={t('allowDifferentClass')}
            checked={allowDifferentClass}
            onCheckedChange={(checked) => {
              setAllowDifferentClass(checked);
              setTargetRoomId(null);
            }}
          />
          {allowDifferentClass ? (
            <p className="text-xs text-[var(--color-warning-700)]">{t('differentClassNotice')}</p>
          ) : null}
        </div>

        <FormField label={t('reasonLabel')} htmlFor="move-reason" required>
          <Textarea
            id="move-reason"
            data-testid="move-reason-input"
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={t('reasonPlaceholder')}
          />
        </FormField>
      </DialogBody>

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          onClick={() => onOpenChange(false)}
          disabled={moveMutation.isPending}
          data-testid="move-room-cancel"
        >
          {tCommon('cancel')}
        </Button>
        <Button
          type="submit"
          variant="primary"
          loading={moveMutation.isPending}
          data-testid="move-room-submit"
        >
          {moveMutation.isPending ? t('submitting') : t('submit')}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function MoveRoomDialog({
  open,
  onOpenChange,
  reservationId,
  slot,
  catalog,
  onMoved,
}: MoveRoomDialogProps) {
  const t = useTranslations('stays.move');
  const tCommon = useTranslations('common');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        size="md"
        closeLabel={tCommon('close')}
        data-testid="move-room-dialog"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ArrowRightLeft className="h-4 w-4 text-[var(--color-brand)]" aria-hidden="true" />
            <span>{t('title')}</span>
          </DialogTitle>
          <DialogDescription>
            {t('desc', {
              from: slot?.roomNumber ?? '—',
              roomClass: slot?.roomClassCode ?? '—',
            })}
          </DialogDescription>
        </DialogHeader>

        {open && slot ? (
          <MoveRoomDialogForm
            key={slot.id}
            onOpenChange={onOpenChange}
            reservationId={reservationId}
            slot={slot}
            catalog={catalog}
            onMoved={onMoved}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
