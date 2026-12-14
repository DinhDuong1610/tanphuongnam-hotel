'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import type { CatalogResponse, Reservation, ReservationRoom } from '@tpn/contracts';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormField,
  Textarea,
  formatDisplayDate,
  formatVnd,
  todayHotelIso,
  toast,
} from '@tpn/ui';
import {
  ArrowRightLeft,
  BadgeDollarSign,
  Ban,
  LogIn,
  LogOut,
  Pencil,
  Printer,
  RotateCcw,
  UserX,
} from 'lucide-react';
import { useAppLocale } from '@/i18n/locale-provider';
import {
  useBulkCheckIns,
  useBulkCheckOuts,
  useCancelReservationRoom,
  useCheckInRoom,
  useCheckOutRoom,
  useNoShowRoom,
  useRestoreCheckInRoom,
  useRevertCheckInRoom,
  useRevertNoShowRoom,
} from '@/lib/api';
import { ChangePriceFromDateDialog } from '@/components/stays/change-price-from-date-dialog';
import {
  DirtyRoomWarningDialog,
  type DirtyRoomSummary,
} from '@/components/stays/dirty-room-warning-dialog';
import { MoveRoomDialog } from '@/components/stays/move-room-dialog';
import { StayErrorBanner } from '@/components/stays/stay-error-banner';
import {
  type StayErrorBannerModel,
  buildStayErrorModel,
  isSameHotelDay,
} from '@/components/stays/stay-helpers';
import {
  StayRestoreConfirmDialog,
  type StayRestoreMode,
} from '@/components/stays/stay-restore-confirm-dialog';
import { EditRoomDialog } from './edit-room-dialog';
import { RegistrationCardPrintDialog } from './registration-card-print-dialog';
import { getRoomStatusBadgeVariant } from './reservation-detail-helpers';

export interface ReservationStayTabProps {
  reservation: Reservation;
  catalog: CatalogResponse;
  onHighlightMissingFields: (reservationRoomId: string, fieldPaths: string[]) => void;
}

export function ReservationStayTab({
  reservation,
  catalog,
  onHighlightMissingFields,
}: ReservationStayTabProps) {
  const t = useTranslations('reservations.detail');
  const tErrors = useTranslations('apiErrors');
  const tCommon = useTranslations('common');
  const { locale } = useAppLocale();
  const [todayIso] = React.useState(() => todayHotelIso());

  const checkInMutation = useCheckInRoom(reservation.id);
  const checkOutMutation = useCheckOutRoom(reservation.id);
  const restoreCheckInMutation = useRestoreCheckInRoom(reservation.id);
  const revertCheckInMutation = useRevertCheckInRoom(reservation.id);
  const noShowMutation = useNoShowRoom(reservation.id);
  const revertNoShowMutation = useRevertNoShowRoom(reservation.id);
  const cancelRoomMutation = useCancelReservationRoom(reservation.id);
  const bulkCheckInsMutation = useBulkCheckIns(reservation.id);
  const bulkCheckOutsMutation = useBulkCheckOuts(reservation.id);

  const [stayError, setStayError] = React.useState<StayErrorBannerModel | null>(null);
  const [editRoomSlot, setEditRoomSlot] = React.useState<ReservationRoom | null>(null);
  const [regCardSlot, setRegCardSlot] = React.useState<ReservationRoom | null>(null);
  const [moveTargetSlot, setMoveTargetSlot] = React.useState<ReservationRoom | null>(null);
  const [repriceSlot, setRepriceSlot] = React.useState<ReservationRoom | null>(null);

  const [dirtyDialogState, setDirtyDialogState] = React.useState<{
    dirtyRooms: DirtyRoomSummary[];
    pendingTarget: { type: 'single'; slot: ReservationRoom } | { type: 'bulk'; ids: string[] };
  } | null>(null);

  const [restoreConfirm, setRestoreConfirm] = React.useState<{
    mode: Extract<StayRestoreMode, 'restore' | 'revert'>;
    slot: ReservationRoom;
  } | null>(null);

  const [cancelSlot, setCancelSlot] = React.useState<ReservationRoom | null>(null);
  const [cancelReason, setCancelReason] = React.useState('');

  const roomById = React.useMemo(
    () => new Map(catalog.rooms.map((r) => [r.id, r])),
    [catalog.rooms],
  );

  const handleStayActionError = (err: unknown, fallbackSlot?: ReservationRoom) => {
    const model = buildStayErrorModel({
      error: err,
      tErrors,
      context: 'stay',
      locale,
      fallbackReservationId: reservation.id,
      fallbackReservationRoomId: fallbackSlot?.id,
    });
    const matchedSlot = model.reservationRoomId
      ? reservation.rooms.find((r) => r.id === model.reservationRoomId)
      : fallbackSlot;
    model.roomLabel = matchedSlot?.roomNumber ?? matchedSlot?.roomClassCode;
    model.reservationCode = reservation.code;
    setStayError(model);
    toast({ title: model.message, variant: 'danger' });
  };

  const executeRoomAction = async (
    slot: ReservationRoom,
    action: 'check-in' | 'check-out' | 'restore' | 'revert' | 'no-show' | 'revert-no-show',
  ) => {
    setStayError(null);
    const roomLabel = slot.roomNumber ?? slot.roomClassCode;
    try {
      if (action === 'check-in') {
        await checkInMutation.mutateAsync(slot.id);
        toast({ title: t('stay.checkInSuccess', { room: roomLabel }), variant: 'success' });
      } else if (action === 'check-out') {
        await checkOutMutation.mutateAsync(slot.id);
        toast({ title: t('stay.checkOutSuccess', { room: roomLabel }), variant: 'success' });
      } else if (action === 'restore') {
        await restoreCheckInMutation.mutateAsync(slot.id);
        toast({ title: t('stay.restoreSuccess', { room: roomLabel }), variant: 'success' });
      } else if (action === 'revert') {
        await revertCheckInMutation.mutateAsync(slot.id);
        toast({ title: t('stay.revertSuccess', { room: roomLabel }), variant: 'success' });
      } else if (action === 'no-show') {
        await noShowMutation.mutateAsync(slot.id);
        toast({ title: t('header.noShowSuccessToast'), variant: 'success' });
      } else {
        await revertNoShowMutation.mutateAsync(slot.id);
        toast({ title: t('header.noShowSuccessToast'), variant: 'success' });
      }
    } catch (err) {
      handleStayActionError(err, slot);
    }
  };

  const collectDirtyRooms = (slots: readonly ReservationRoom[]): DirtyRoomSummary[] => {
    const result: DirtyRoomSummary[] = [];
    for (const slot of slots) {
      if (!slot.roomId) continue;
      const meta = roomById.get(slot.roomId);
      if (meta?.hkStatus === 'DIRTY') {
        result.push({
          roomNumber: meta.number,
          roomClassCode: slot.roomClassCode,
          hkStatus: meta.hkStatus,
        });
      }
    }
    return result;
  };

  const requestSingleCheckIn = (slot: ReservationRoom) => {
    const dirtyRooms = collectDirtyRooms([slot]);
    if (dirtyRooms.length > 0) {
      setDirtyDialogState({ dirtyRooms, pendingTarget: { type: 'single', slot } });
      return;
    }
    void executeRoomAction(slot, 'check-in');
  };

  const confirmedAssignedSlots = reservation.rooms.filter(
    (rm) => rm.status === 'CONFIRMED' && Boolean(rm.roomId),
  );
  const confirmedAssignedIds = confirmedAssignedSlots.map((rm) => rm.id);
  const inHouseIds = reservation.rooms
    .filter((rm) => rm.status === 'IN_HOUSE')
    .map((rm) => rm.id);

  const executeBulkCheckIn = async (ids: string[]) => {
    if (ids.length === 0) return;
    setStayError(null);
    try {
      const res = await bulkCheckInsMutation.mutateAsync({
        reservationRoomIds: ids,
      });
      toast({
        title: t('stay.bulkCheckInSuccess', { count: res.items.length }),
        variant: 'success',
      });
    } catch (err) {
      handleStayActionError(err);
    }
  };

  const requestBulkCheckIn = () => {
    if (confirmedAssignedIds.length === 0) return;
    const dirtyRooms = collectDirtyRooms(confirmedAssignedSlots);
    if (dirtyRooms.length > 0) {
      setDirtyDialogState({ dirtyRooms, pendingTarget: { type: 'bulk', ids: confirmedAssignedIds } });
      return;
    }
    void executeBulkCheckIn(confirmedAssignedIds);
  };

  const handleConfirmDirtyCheckIn = async () => {
    if (!dirtyDialogState) return;
    const pending = dirtyDialogState.pendingTarget;
    setDirtyDialogState(null);
    if (pending.type === 'single') {
      await executeRoomAction(pending.slot, 'check-in');
    } else {
      await executeBulkCheckIn(pending.ids);
    }
  };

  const handleBulkCheckOut = async () => {
    if (inHouseIds.length === 0) return;
    setStayError(null);
    try {
      const res = await bulkCheckOutsMutation.mutateAsync({
        reservationRoomIds: inHouseIds,
      });
      toast({
        title: t('stay.bulkCheckOutSuccess', { count: res.items.length }),
        variant: 'success',
      });
    } catch (err) {
      handleStayActionError(err);
    }
  };

  const handleConfirmRestoreOrRevert = async () => {
    if (!restoreConfirm) return;
    const { mode, slot } = restoreConfirm;
    setRestoreConfirm(null);
    await executeRoomAction(slot, mode);
  };

  const handleCancelRoomConfirm = async () => {
    if (!cancelSlot) return;
    setStayError(null);
    try {
      await cancelRoomMutation.mutateAsync({
        rid: cancelSlot.id,
        reason: cancelReason.trim() || undefined,
      });
      toast({ title: t('header.cancelSuccessToast'), variant: 'success' });
      setCancelSlot(null);
      setCancelReason('');
    } catch (err) {
      handleStayActionError(err, cancelSlot);
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-[var(--text-md)]">{t('stay.title')}</CardTitle>
              <CardDescription>{t('stay.description')}</CardDescription>
            </div>

            {reservation.rooms.length > 1 ? (
              <div className="flex flex-wrap items-center gap-2">
                {confirmedAssignedIds.length > 0 ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    loading={bulkCheckInsMutation.isPending}
                    onClick={requestBulkCheckIn}
                    leftIcon={<LogIn className="h-3.5 w-3.5" aria-hidden="true" />}
                    data-testid="bulk-checkin-button"
                  >
                    {t('actions.bulkCheckIn')}
                  </Button>
                ) : null}
                {inHouseIds.length > 0 ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    loading={bulkCheckOutsMutation.isPending}
                    onClick={() => void handleBulkCheckOut()}
                    leftIcon={<LogOut className="h-3.5 w-3.5" aria-hidden="true" />}
                    data-testid="bulk-checkout-button"
                  >
                    {t('actions.bulkCheckOut')}
                  </Button>
                ) : null}
              </div>
            ) : null}
          </div>
        </CardHeader>

        <CardContent className="space-y-3">
          {stayError ? (
            <StayErrorBanner
              error={stayError}
              onJumpToGuests={onHighlightMissingFields}
              testId="stay-error-banner"
            />
          ) : null}

          <div className="space-y-3">
            {reservation.rooms.map((slot, idx) => {
              const repGuest =
                slot.guests.find((g) => g.isRepresentative)?.guest ?? slot.guests[0]?.guest;
              const isConfirmed = slot.status === 'CONFIRMED';
              const isTentative = slot.status === 'TENTATIVE';
              const isInHouse = slot.status === 'IN_HOUSE';
              const isCheckedOut = slot.status === 'CHECKED_OUT';
              const isNoShow = slot.status === 'NO_SHOW';
              const canRestoreToday = isCheckedOut && isSameHotelDay(slot.checkedOutAt, todayIso);
              const canRevertToday = isInHouse && isSameHotelDay(slot.checkedInAt, todayIso);

              return (
                <div
                  key={slot.id}
                  data-testid={`stay-room-card-${idx}`}
                  className="space-y-3 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-border-subtle)] pb-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[var(--color-text)]">
                        {slot.roomNumber
                          ? `${t('header.roomLabelPrefix')} ${slot.roomNumber}`
                          : `${t('header.unassignedSlot')} #${idx + 1}`}
                      </span>
                      <Badge variant="outline" className="font-[var(--font-mono)]">
                        {slot.roomClassCode}
                      </Badge>
                      <Badge
                        variant={getRoomStatusBadgeVariant(slot.status)}
                        data-testid={`room-status-badge-${idx}`}
                      >
                        {t(`statuses.${slot.status}`)}
                      </Badge>
                      {repGuest ? (
                        <span className="text-xs text-[var(--color-text-secondary)]">
                          · {repGuest.fullName}
                        </span>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs font-[var(--font-mono)] tabular-nums">
                      <span>
                        {formatDisplayDate(slot.arrivalAt)} – {formatDisplayDate(slot.departureAt)}
                      </span>
                      <Badge variant="default">
                        {tCommon('nightCount', { count: slot.nights })}
                      </Badge>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                    <div>
                      <span className="text-[var(--color-text-muted)]">{t('header.totalVnd')}: </span>
                      <strong className="font-[var(--font-mono)] tabular-nums">
                        {formatVnd(slot.totalVnd)} ₫
                      </strong>
                    </div>
                    <div>
                      <span className="text-[var(--color-text-muted)]">{t('header.depositVnd')}: </span>
                      <strong className="font-[var(--font-mono)] tabular-nums">
                        {formatVnd(slot.depositVnd)} ₫
                      </strong>
                    </div>
                    <div>
                      <span className="text-[var(--color-text-muted)]">{t('header.paidVnd')}: </span>
                      <strong className="font-[var(--font-mono)] tabular-nums">
                        {formatVnd(slot.paidVnd)} ₫
                      </strong>
                    </div>
                    <div>
                      <span className="text-[var(--color-text-muted)]">{t('header.remainingVnd')}: </span>
                      <strong className="font-[var(--font-mono)] text-[var(--color-brand-700)] tabular-nums">
                        {formatVnd(slot.remainingVnd)} ₫
                      </strong>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {isConfirmed ? (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant="primary"
                          loading={checkInMutation.isPending}
                          disabled={!slot.roomId}
                          onClick={() => requestSingleCheckIn(slot)}
                          leftIcon={<LogIn className="h-3.5 w-3.5" aria-hidden="true" />}
                          data-testid={`room-checkin-${idx}`}
                        >
                          {t('actions.checkIn')}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => void executeRoomAction(slot, 'no-show')}
                          leftIcon={<UserX className="h-3.5 w-3.5" aria-hidden="true" />}
                          data-testid={`room-noshow-${idx}`}
                        >
                          {t('actions.noShow')}
                        </Button>
                      </>
                    ) : null}

                    {isInHouse ? (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant="primary"
                          loading={checkOutMutation.isPending}
                          onClick={() => void executeRoomAction(slot, 'check-out')}
                          leftIcon={<LogOut className="h-3.5 w-3.5" aria-hidden="true" />}
                          data-testid={`room-checkout-${idx}`}
                        >
                          {t('actions.checkOut')}
                        </Button>
                        {canRevertToday ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setRestoreConfirm({ mode: 'revert', slot })}
                            leftIcon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
                            data-testid={`room-revert-checkin-${idx}`}
                          >
                            {t('actions.revertCheckIn')}
                          </Button>
                        ) : null}
                      </>
                    ) : null}

                    {canRestoreToday ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        loading={restoreCheckInMutation.isPending}
                        onClick={() => setRestoreConfirm({ mode: 'restore', slot })}
                        leftIcon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
                        data-testid={`room-restore-checkin-${idx}`}
                      >
                        {t('actions.restoreCheckIn')}
                      </Button>
                    ) : null}

                    {isNoShow ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void executeRoomAction(slot, 'revert-no-show')}
                        leftIcon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
                      >
                        {t('actions.revertNoShow')}
                      </Button>
                    ) : null}

                    {(isTentative || isConfirmed || isInHouse) && slot.roomId ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setMoveTargetSlot(slot)}
                        leftIcon={<ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />}
                        data-testid={`room-move-${idx}`}
                      >
                        {t('actions.moveRoom')}
                      </Button>
                    ) : null}

                    {isTentative || isConfirmed || isInHouse ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setEditRoomSlot(slot)}
                        leftIcon={<Pencil className="h-3.5 w-3.5" aria-hidden="true" />}
                        data-testid={`room-edit-${idx}`}
                      >
                        {t('actions.editRoom')}
                      </Button>
                    ) : null}

                    {isTentative || isConfirmed || isInHouse ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setRepriceSlot(slot)}
                        leftIcon={<BadgeDollarSign className="h-3.5 w-3.5" aria-hidden="true" />}
                        data-testid={`room-reprice-${idx}`}
                      >
                        {t('actions.editPriceFromDate')}
                      </Button>
                    ) : null}

                    {slot.status !== 'CANCELLED' && slot.status !== 'NO_SHOW' ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setRegCardSlot(slot)}
                        leftIcon={<Printer className="h-3.5 w-3.5" aria-hidden="true" />}
                        data-testid={`room-registration-card-${idx}`}
                      >
                        {t('actions.registrationCard')}
                      </Button>
                    ) : null}

                    {isTentative || isConfirmed || isNoShow ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="text-[var(--color-danger-600)] hover:bg-[var(--color-danger-50)]"
                        onClick={() => setCancelSlot(slot)}
                        leftIcon={<Ban className="h-3.5 w-3.5" aria-hidden="true" />}
                        data-testid={`room-cancel-${idx}`}
                      >
                        {t('actions.cancelRoom')}
                      </Button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <EditRoomDialog
        open={Boolean(editRoomSlot)}
        onOpenChange={(open) => !open && setEditRoomSlot(null)}
        reservationId={reservation.id}
        slot={editRoomSlot}
        catalog={catalog}
      />

      <RegistrationCardPrintDialog
        open={Boolean(regCardSlot)}
        onOpenChange={(open) => !open && setRegCardSlot(null)}
        reservationCode={reservation.code}
        slot={regCardSlot}
      />

      <MoveRoomDialog
        open={Boolean(moveTargetSlot)}
        onOpenChange={(open) => !open && setMoveTargetSlot(null)}
        reservationId={reservation.id}
        slot={moveTargetSlot}
        catalog={catalog}
      />

      <ChangePriceFromDateDialog
        open={Boolean(repriceSlot)}
        onOpenChange={(open) => !open && setRepriceSlot(null)}
        reservationId={reservation.id}
        slot={repriceSlot}
        catalog={catalog}
      />

      <DirtyRoomWarningDialog
        open={Boolean(dirtyDialogState)}
        onOpenChange={(open) => !open && setDirtyDialogState(null)}
        dirtyRooms={dirtyDialogState?.dirtyRooms ?? []}
        loading={checkInMutation.isPending || bulkCheckInsMutation.isPending}
        onConfirm={() => void handleConfirmDirtyCheckIn()}
      />

      <StayRestoreConfirmDialog
        open={Boolean(restoreConfirm)}
        onOpenChange={(open) => !open && setRestoreConfirm(null)}
        mode={restoreConfirm?.mode ?? 'restore'}
        roomLabel={restoreConfirm?.slot.roomNumber ?? restoreConfirm?.slot.roomClassCode}
        reservationCode={reservation.code}
        loading={restoreCheckInMutation.isPending || revertCheckInMutation.isPending}
        onConfirm={() => void handleConfirmRestoreOrRevert()}
      />

      {/* Cancel room dialog */}
      <Dialog open={Boolean(cancelSlot)} onOpenChange={(open) => !open && setCancelSlot(null)}>
        <DialogContent size="sm" closeLabel={tCommon('close')}>
          <DialogHeader>
            <DialogTitle>{t('dialogs.cancelRoomTitle')}</DialogTitle>
            <DialogDescription>{t('dialogs.cancelRoomDesc')}</DialogDescription>
          </DialogHeader>
          <DialogBody>
            <FormField label={t('dialogs.cancelReasonLabel')} htmlFor="cancel-room-reason">
              <Textarea
                id="cancel-room-reason"
                rows={2}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder={t('dialogs.cancelReasonPlaceholder')}
              />
            </FormField>
          </DialogBody>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setCancelSlot(null)}
              disabled={cancelRoomMutation.isPending}
            >
              {tCommon('cancel')}
            </Button>
            <Button
              type="button"
              variant="danger"
              loading={cancelRoomMutation.isPending}
              onClick={() => void handleCancelRoomConfirm()}
              data-testid="confirm-cancel-room"
            >
              {t('dialogs.confirmCancel')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
