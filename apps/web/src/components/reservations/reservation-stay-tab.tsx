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
  Checkbox,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormField,
  Input,
  MoneyInput,
  Select,
  type SelectOption,
  Switch,
  Textarea,
  formatDisplayDate,
  formatVnd,
  toast,
} from '@tpn/ui';
import {
  AlertCircle,
  ArrowRightLeft,
  BadgeDollarSign,
  Ban,
  LogIn,
  LogOut,
  RotateCcw,
  UserX,
} from 'lucide-react';
import {
  isApiClientError,
  useBulkCheckIns,
  useBulkCheckOuts,
  useCancelReservationRoom,
  useCheckInRoom,
  useCheckOutRoom,
  useMoveRoom,
  useNoShowRoom,
  useRestoreCheckInRoom,
  useRevertCheckInRoom,
  useRevertNoShowRoom,
  useUpdateReservationRoom,
} from '@/lib/api';
import {
  type ParsedStayMissingDetails,
  getRoomStatusBadgeVariant,
  parseStayMissingDetails,
} from './reservation-detail-helpers';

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
  const tCommon = useTranslations('common');

  const checkInMutation = useCheckInRoom(reservation.id);
  const checkOutMutation = useCheckOutRoom(reservation.id);
  const restoreCheckInMutation = useRestoreCheckInRoom(reservation.id);
  const revertCheckInMutation = useRevertCheckInRoom(reservation.id);
  const noShowMutation = useNoShowRoom(reservation.id);
  const revertNoShowMutation = useRevertNoShowRoom(reservation.id);
  const cancelRoomMutation = useCancelReservationRoom(reservation.id);
  const bulkCheckInsMutation = useBulkCheckIns(reservation.id);
  const bulkCheckOutsMutation = useBulkCheckOuts(reservation.id);
  const moveRoomMutation = useMoveRoom(reservation.id);
  const updateRoomMutation = useUpdateReservationRoom(reservation.id);

  const [stayError, setStayError] = React.useState<{
    message: string;
    missing: ParsedStayMissingDetails | null;
    targetRoomId?: string;
  } | null>(null);

  const [moveTargetSlot, setMoveTargetSlot] = React.useState<ReservationRoom | null>(null);
  const [moveToRoomId, setMoveToRoomId] = React.useState<string | null>(null);
  const [allowDifferentClass, setAllowDifferentClass] = React.useState(false);
  const [moveReason, setMoveReason] = React.useState('');
  const [moveFormError, setMoveFormError] = React.useState<string | null>(null);

  const [repriceSlot, setRepriceSlot] = React.useState<ReservationRoom | null>(null);
  const [priceFromDate, setPriceFromDate] = React.useState<string>('');
  const [repriceTypeId, setRepriceTypeId] = React.useState<string>('');
  const [repriceFixed, setRepriceFixed] = React.useState(true);
  const [repriceVnd, setRepriceVnd] = React.useState<number | null>(null);
  const [repriceUsd, setRepriceUsd] = React.useState<string>('');
  const [repriceError, setRepriceError] = React.useState<string | null>(null);

  const [cancelSlot, setCancelSlot] = React.useState<ReservationRoom | null>(null);
  const [cancelReason, setCancelReason] = React.useState('');

  const handleStayActionError = (err: unknown, fallbackRoomId?: string) => {
    if (isApiClientError(err)) {
      const parsedMissing = parseStayMissingDetails(err.details);
      setStayError({
        message: err.message,
        missing: parsedMissing,
        targetRoomId: parsedMissing?.reservationRoomId ?? fallbackRoomId,
      });
      toast({ title: err.message, variant: 'danger' });
      return;
    }
    const fallbackMsg = t('stay.missingF12Title');
    setStayError({ message: fallbackMsg, missing: null, targetRoomId: fallbackRoomId });
    toast({ title: fallbackMsg, variant: 'danger' });
  };

  const runRoomAction = async (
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
      handleStayActionError(err, slot.id);
    }
  };

  const confirmedAssignedIds = reservation.rooms
    .filter((rm) => rm.status === 'CONFIRMED' && Boolean(rm.roomId))
    .map((rm) => rm.id);
  const inHouseIds = reservation.rooms
    .filter((rm) => rm.status === 'IN_HOUSE')
    .map((rm) => rm.id);

  const handleBulkCheckIn = async () => {
    if (confirmedAssignedIds.length === 0) return;
    setStayError(null);
    try {
      const res = await bulkCheckInsMutation.mutateAsync({
        reservationRoomIds: confirmedAssignedIds,
      });
      toast({
        title: t('stay.bulkCheckInSuccess', { count: res.items.length }),
        variant: 'success',
      });
    } catch (err) {
      handleStayActionError(err);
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

  const openMoveDialog = (slot: ReservationRoom) => {
    setMoveTargetSlot(slot);
    setMoveToRoomId(null);
    setAllowDifferentClass(false);
    setMoveReason('');
    setMoveFormError(null);
  };

  const moveRoomOptions = React.useMemo<SelectOption[]>(() => {
    if (!moveTargetSlot) return [];
    return catalog.rooms
      .filter(
        (r) =>
          r.id !== moveTargetSlot.roomId &&
          r.hkStatus !== 'OUT_OF_ORDER' &&
          r.hkStatus !== 'REPAIR' &&
          r.hkStatus !== 'LOCKED' &&
          (allowDifferentClass || r.roomClassId === moveTargetSlot.roomClassId),
      )
      .map((r) => ({
        value: r.id,
        label: `${t('header.roomLabelPrefix')} ${r.number} (${r.roomClassCode})`,
        description: `Tầng ${r.floor}`,
        keywords: `${r.number} ${r.roomClassCode}`,
      }));
  }, [allowDifferentClass, catalog.rooms, moveTargetSlot, t]);

  const handleMoveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moveTargetSlot) return;
    if (!moveToRoomId) {
      setMoveFormError(t('stay.targetRoomRequired'));
      return;
    }
    if (!moveReason.trim()) {
      setMoveFormError(t('stay.moveReasonRequired'));
      return;
    }
    setMoveFormError(null);
    try {
      const updated = await moveRoomMutation.mutateAsync({
        rid: moveTargetSlot.id,
        input: {
          roomId: moveToRoomId,
          reason: moveReason.trim(),
          allowDifferentClass,
        },
      });
      toast({
        title: t('stay.moveSuccess', { room: updated.roomNumber ?? '' }),
        variant: 'success',
      });
      setMoveTargetSlot(null);
    } catch (err) {
      setMoveFormError(isApiClientError(err) ? err.message : t('stay.missingF12Title'));
    }
  };

  const openRepriceDialog = (slot: ReservationRoom) => {
    setRepriceSlot(slot);
    setPriceFromDate(slot.roomNights[0]?.stayDate ?? '');
    setRepriceTypeId(slot.priceTypeId);
    setRepriceFixed(true);
    setRepriceVnd(slot.roomNights[0]?.priceVnd ?? 0);
    setRepriceUsd(slot.roomNights[0]?.priceUsd ?? '0.00');
    setRepriceError(null);
  };

  const handleRepriceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!repriceSlot || !priceFromDate) return;
    setRepriceError(null);
    try {
      await updateRoomMutation.mutateAsync({
        rid: repriceSlot.id,
        input: {
          priceFromDate,
          priceTypeId: repriceTypeId,
          fixedPrice: repriceFixed,
          ...(repriceFixed ? { priceVnd: repriceVnd ?? 0, priceUsd: repriceUsd || null } : {}),
        },
      });
      toast({
        title: t('stay.priceUpdatedSuccess', { date: formatDisplayDate(priceFromDate) }),
        variant: 'success',
      });
      setRepriceSlot(null);
    } catch (err) {
      setRepriceError(isApiClientError(err) ? err.message : t('stay.missingF12Title'));
    }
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
      handleStayActionError(err, cancelSlot.id);
    }
  };

  const formatFieldLabel = (fieldKey: string): string => {
    const knownKeys = new Set([
      'guests',
      'fullName',
      'gender',
      'dob',
      'nationalityIso3',
      'idType',
      'idNumber',
      'addressLine',
      'ward',
      'province',
      'visaType',
      'visaNumber',
      'entryDate',
      'entryPort',
      'entryPurpose',
    ]);
    return knownKeys.has(fieldKey)
      ? t(`fieldNames.${fieldKey as 'fullName'}`)
      : fieldKey;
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
                    onClick={() => void handleBulkCheckIn()}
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
            <div
              role="alert"
              data-testid="stay-error-banner"
              className="space-y-2 rounded-[var(--radius-md)] border border-[var(--color-danger-200)] bg-[var(--color-danger-50)] p-3 text-[var(--text-sm)] text-[var(--color-danger-700)]"
            >
              <div className="flex items-start gap-2 font-semibold">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{stayError.message}</span>
              </div>

              {stayError.missing ? (
                <div className="space-y-1.5 pl-6">
                  <p className="text-xs font-medium">{t('stay.missingF12Desc')}</p>
                  <ul className="list-disc space-y-0.5 pl-4 text-xs">
                    {stayError.missing.fields.map((item, i) => (
                      <li key={`${item.pathKey}-${i}`}>
                        <strong>{formatFieldLabel(item.fieldKey)}</strong> — {item.message}
                      </li>
                    ))}
                  </ul>
                  {stayError.targetRoomId ? (
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      data-testid="go-to-guests-missing-btn"
                      onClick={() =>
                        onHighlightMissingFields(
                          stayError.targetRoomId!,
                          stayError.missing!.fields.map((f) => f.pathKey),
                        )
                      }
                    >
                      {t('stay.goToGuestsAction')}
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </div>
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
                      <Badge variant={getRoomStatusBadgeVariant(slot.status)} data-testid={`room-status-badge-${idx}`}>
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
                          onClick={() => void runRoomAction(slot, 'check-in')}
                          leftIcon={<LogIn className="h-3.5 w-3.5" aria-hidden="true" />}
                          data-testid={`room-checkin-${idx}`}
                        >
                          {t('actions.checkIn')}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => void runRoomAction(slot, 'no-show')}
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
                          onClick={() => void runRoomAction(slot, 'check-out')}
                          leftIcon={<LogOut className="h-3.5 w-3.5" aria-hidden="true" />}
                          data-testid={`room-checkout-${idx}`}
                        >
                          {t('actions.checkOut')}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => void runRoomAction(slot, 'revert')}
                          leftIcon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
                          data-testid={`room-revert-checkin-${idx}`}
                        >
                          {t('actions.revertCheckIn')}
                        </Button>
                      </>
                    ) : null}

                    {isCheckedOut ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        loading={restoreCheckInMutation.isPending}
                        onClick={() => void runRoomAction(slot, 'restore')}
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
                        onClick={() => void runRoomAction(slot, 'revert-no-show')}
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
                        onClick={() => openMoveDialog(slot)}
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
                        onClick={() => openRepriceDialog(slot)}
                        leftIcon={<BadgeDollarSign className="h-3.5 w-3.5" aria-hidden="true" />}
                        data-testid={`room-reprice-${idx}`}
                      >
                        {t('actions.editPriceFromDate')}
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

      {/* Move room dialog */}
      <Dialog open={Boolean(moveTargetSlot)} onOpenChange={(open) => !open && setMoveTargetSlot(null)}>
        <DialogContent size="md" closeLabel={tCommon('close')}>
          <DialogHeader>
            <DialogTitle>{t('stay.moveDialogTitle')}</DialogTitle>
            <DialogDescription>
              {t('stay.moveDialogDesc', {
                from: moveTargetSlot?.roomNumber ?? moveTargetSlot?.roomClassCode ?? '—',
              })}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleMoveSubmit} noValidate>
            <DialogBody className="space-y-3">
              {moveFormError ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-[var(--radius-sm)] border border-[var(--color-danger-200)] bg-[var(--color-danger-50)] px-3 py-2 text-[var(--text-sm)] text-[var(--color-danger-700)]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{moveFormError}</span>
                </div>
              ) : null}

              <FormField label={t('stay.targetRoomLabel')} htmlFor="move-target-room" required>
                <Select
                  id="move-target-room"
                  options={moveRoomOptions}
                  value={moveToRoomId}
                  onValueChange={setMoveToRoomId}
                  placeholder={t('stay.targetRoomPlaceholder')}
                  searchable
                />
              </FormField>

              <Checkbox
                id="move-allow-diff-class"
                label={t('stay.allowDifferentClassLabel')}
                checked={allowDifferentClass}
                onCheckedChange={(checked) => {
                  setAllowDifferentClass(checked === true);
                  setMoveToRoomId(null);
                }}
              />

              <FormField label={t('stay.moveReasonLabel')} htmlFor="move-reason" required>
                <Textarea
                  id="move-reason"
                  rows={2}
                  value={moveReason}
                  onChange={(e) => setMoveReason(e.target.value)}
                  placeholder={t('stay.moveReasonPlaceholder')}
                />
              </FormField>
            </DialogBody>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setMoveTargetSlot(null)}
                disabled={moveRoomMutation.isPending}
              >
                {tCommon('cancel')}
              </Button>
              <Button type="submit" loading={moveRoomMutation.isPending} data-testid="move-room-submit">
                {t('stay.moveSubmit')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Reprice from date X dialog */}
      <Dialog open={Boolean(repriceSlot)} onOpenChange={(open) => !open && setRepriceSlot(null)}>
        <DialogContent size="md" closeLabel={tCommon('close')}>
          <DialogHeader>
            <DialogTitle>{t('stay.priceFromDateTitle')}</DialogTitle>
            <DialogDescription>{t('stay.priceFromDateDesc')}</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleRepriceSubmit} noValidate>
            <DialogBody className="space-y-3">
              {repriceError ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-[var(--radius-sm)] border border-[var(--color-danger-200)] bg-[var(--color-danger-50)] px-3 py-2 text-[var(--text-sm)] text-[var(--color-danger-700)]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{repriceError}</span>
                </div>
              ) : null}

              <FormField label={t('stay.priceFromDateLabel')} htmlFor="reprice-from-date" required>
                <Select
                  id="reprice-from-date"
                  value={priceFromDate || null}
                  onValueChange={(v) => setPriceFromDate(v ?? '')}
                  options={(repriceSlot?.roomNights ?? []).map((n) => ({
                    value: n.stayDate,
                    label: `${formatDisplayDate(n.stayDate)} (${formatVnd(n.priceVnd)} ₫)`,
                  }))}
                />
              </FormField>

              <FormField label={t('stay.newPriceTypeLabel')} htmlFor="reprice-type" required>
                <Select
                  id="reprice-type"
                  value={repriceTypeId || null}
                  onValueChange={(v) => setRepriceTypeId(v ?? '')}
                  options={catalog.priceTypes.map((pt) => ({
                    value: pt.id,
                    label: pt.name,
                  }))}
                />
              </FormField>

              <Switch
                id="reprice-fixed"
                label={t('stay.keepRackLabel')}
                checked={repriceFixed}
                onCheckedChange={setRepriceFixed}
              />

              {repriceFixed ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <FormField label={t('stay.newPriceVndLabel')} htmlFor="reprice-vnd" required>
                    <MoneyInput
                      id="reprice-vnd"
                      currency="VND"
                      min={0}
                      value={repriceVnd}
                      onValueChange={setRepriceVnd}
                    />
                  </FormField>
                  <FormField label={t('stay.newPriceUsdLabel')} htmlFor="reprice-usd">
                    <Input
                      id="reprice-usd"
                      value={repriceUsd}
                      onChange={(e) => setRepriceUsd(e.target.value)}
                      className="text-right font-[var(--font-mono)] tabular-nums"
                    />
                  </FormField>
                </div>
              ) : null}
            </DialogBody>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setRepriceSlot(null)}
                disabled={updateRoomMutation.isPending}
              >
                {tCommon('cancel')}
              </Button>
              <Button type="submit" loading={updateRoomMutation.isPending}>
                {t('actions.applyPriceFromDate')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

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
