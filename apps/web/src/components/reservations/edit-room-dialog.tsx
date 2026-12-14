'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import type { CatalogResponse, ReservationRoom } from '@tpn/contracts';
import {
  Badge,
  Button,
  DatePicker,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormField,
  Input,
  NumberInput,
  Select,
  formatDisplayDate,
  formatVnd,
  toHotelDayjs,
  toHotelIsoDateTime,
  toast,
} from '@tpn/ui';
import { AlertCircle, AlertTriangle, Lock } from 'lucide-react';
import { useAppLocale } from '@/i18n/locale-provider';
import {
  type StayRoomUpdateInput,
  formatApiErrorMessage,
  usePricingQuote,
  useUpdateReservationRoom,
} from '@/lib/api';
import { calculateRoomTotalBigInt } from '@/components/stays/stay-helpers';

export interface EditRoomDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  reservationId: string;
  slot: ReservationRoom | null;
  catalog: CatalogResponse;
  onUpdated?: (room: ReservationRoom) => void;
}

function splitHotelDateTime(
  isoDateTime: string,
  fallbackTime: string,
): { date: string; time: string } {
  const parsed = toHotelDayjs(isoDateTime);
  if (!parsed) {
    return { date: isoDateTime.slice(0, 10), time: fallbackTime };
  }
  return {
    date: parsed.format('YYYY-MM-DD'),
    time: parsed.format('HH:mm'),
  };
}

function buildHotelIso(dateIso: string, timeStr: string): string | null {
  const match = /^(\d{2}):(\d{2})$/.exec(timeStr.trim());
  if (!match) return null;
  return toHotelIsoDateTime(dateIso, Number(match[1]), Number(match[2]));
}

export function EditRoomDialog({
  open,
  onOpenChange,
  reservationId,
  slot,
  catalog,
  onUpdated,
}: EditRoomDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {slot ? (
        <EditRoomDialogInner
          key={`${slot.id}-${open ? 'open' : 'closed'}`}
          open={open}
          onOpenChange={onOpenChange}
          reservationId={reservationId}
          slot={slot}
          catalog={catalog}
          onUpdated={onUpdated}
        />
      ) : null}
    </Dialog>
  );
}

interface InnerProps extends EditRoomDialogProps {
  slot: ReservationRoom;
}

function EditRoomDialogInner({
  open,
  onOpenChange,
  reservationId,
  slot,
  catalog,
  onUpdated,
}: InnerProps) {
  const t = useTranslations('reservations.detail.editRoom');
  const tDetail = useTranslations('reservations.detail');
  const tErrors = useTranslations('apiErrors');
  const tCommon = useTranslations('common');
  const { locale } = useAppLocale();

  const updateRoomMutation = useUpdateReservationRoom(reservationId);
  const initialArrival = splitHotelDateTime(slot.arrivalAt, '14:00');
  const initialDeparture = splitHotelDateTime(slot.departureAt, '12:00');

  const [arrivalDate, setArrivalDate] = React.useState(initialArrival.date);
  const [arrivalTime, setArrivalTime] = React.useState(initialArrival.time);
  const [departureDate, setDepartureDate] = React.useState(initialDeparture.date);
  const [departureTime, setDepartureTime] = React.useState(initialDeparture.time);
  const [roomClassId, setRoomClassId] = React.useState(slot.roomClassId);
  const [adults, setAdults] = React.useState<number | null>(slot.adults);
  const [children, setChildren] = React.useState<number | null>(slot.children);
  const [breakfast, setBreakfast] = React.useState<number | null>(slot.breakfast);
  const [formError, setFormError] = React.useState<string | null>(null);

  const isInHouse = slot.status === 'IN_HOUSE';
  const roomClassChanged = roomClassId !== slot.roomClassId;
  const assignedClassChangeBlocked = !isInHouse && Boolean(slot.roomId) && roomClassChanged;
  const controlsDisabled = isInHouse || updateRoomMutation.isPending;

  const arrivalIso = React.useMemo(
    () => buildHotelIso(arrivalDate, arrivalTime),
    [arrivalDate, arrivalTime],
  );
  const departureIso = React.useMemo(
    () => buildHotelIso(departureDate, departureTime),
    [departureDate, departureTime],
  );
  const intervalValid = Boolean(
    arrivalIso && departureIso && Date.parse(departureIso) > Date.parse(arrivalIso),
  );

  const priceType = React.useMemo(
    () => catalog.priceTypes.find((pt) => pt.id === slot.priceTypeId),
    [catalog.priceTypes, slot.priceTypeId],
  );
  const isFoc = Boolean(priceType?.isFoc);

  const preservedUnitPriceVnd =
    slot.fixedPrice && !isFoc && !roomClassChanged
      ? (slot.roomNights[0]?.priceVnd ?? null)
      : null;

  const canQuote =
    open &&
    !isInHouse &&
    Boolean(roomClassId && arrivalDate && departureDate && departureDate >= arrivalDate) &&
    intervalValid;

  const quoteQuery = usePricingQuote(
    {
      roomClassId,
      from: arrivalDate,
      to: departureDate,
      priceTypeId: slot.priceTypeId,
      ...(preservedUnitPriceVnd != null ? { priceVnd: preservedUnitPriceVnd } : {}),
    },
    { enabled: canQuote },
  );

  const previewSummary = React.useMemo(() => {
    if (isInHouse) {
      return {
        nightsCount: slot.nights,
        newTotalVnd: slot.totalVnd,
        deltaVnd: 0,
      };
    }

    if (!quoteQuery.data) {
      return {
        nightsCount: slot.nights,
        newTotalVnd: slot.totalVnd,
        deltaVnd: 0,
      };
    }

    const oldNightMap = new Map(slot.roomNights.map((n) => [n.stayDate, n]));
    const firstOldNight = slot.roomNights[0];
    const effectiveNights = quoteQuery.data.nights.map((n) => {
      if (!roomClassChanged && firstOldNight) {
        const existing = oldNightMap.get(n.stayDate);
        return { priceVnd: existing?.priceVnd ?? firstOldNight.priceVnd };
      }
      return { priceVnd: n.priceVnd };
    });

    const computed = calculateRoomTotalBigInt(
      effectiveNights,
      isFoc ? 0 : slot.discountPercent,
      isFoc ? 0 : slot.discountAmountVnd,
      isFoc,
    );

    return {
      nightsCount: effectiveNights.length,
      newTotalVnd: computed.totalVnd,
      deltaVnd: computed.totalVnd - slot.totalVnd,
    };
  }, [
    isFoc,
    isInHouse,
    quoteQuery.data,
    roomClassChanged,
    slot.discountAmountVnd,
    slot.discountPercent,
    slot.nights,
    slot.roomNights,
    slot.totalVnd,
  ]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isInHouse || assignedClassChangeBlocked) return;

    if (!arrivalIso || !departureIso || !intervalValid) {
      setFormError(t('invalidIntervalError'));
      return;
    }
    if (
      adults === null ||
      adults < 0 ||
      !Number.isInteger(adults) ||
      children === null ||
      children < 0 ||
      !Number.isInteger(children) ||
      breakfast === null ||
      breakfast < 0 ||
      !Number.isInteger(breakfast)
    ) {
      setFormError(t('invalidOccupancyError'));
      return;
    }

    setFormError(null);
    const arrivalChanged = Date.parse(arrivalIso) !== Date.parse(slot.arrivalAt);
    const departureChanged = Date.parse(departureIso) !== Date.parse(slot.departureAt);

    const input: StayRoomUpdateInput = {
      ...(arrivalChanged ? { arrivalAt: arrivalIso } : {}),
      ...(departureChanged ? { departureAt: departureIso } : {}),
      ...(roomClassChanged ? { roomClassId } : {}),
      ...(roomClassChanged && slot.fixedPrice ? { fixedPrice: false, priceVnd: null } : {}),
      adults,
      children,
      breakfast,
    };

    try {
      const updated = await updateRoomMutation.mutateAsync({
        rid: slot.id,
        input,
      });
      toast({
        title: t('successToast'),
        variant: 'success',
      });
      onOpenChange(false);
      onUpdated?.(updated);
    } catch (err) {
      setFormError(
        formatApiErrorMessage(err, tErrors, {
          context: 'stay',
          locale,
        }),
      );
    }
  };

  return (
    <DialogContent size="lg" closeLabel={tCommon('close')} data-testid="edit-room-dialog">
      <DialogHeader>
        <DialogTitle>{t('title')}</DialogTitle>
        <DialogDescription>{t('description')}</DialogDescription>
      </DialogHeader>

      <form onSubmit={(e) => void handleSubmit(e)} noValidate>
        <DialogBody className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] px-3 py-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="font-[var(--font-mono)]">
                {slot.roomClassCode}
              </Badge>
              {slot.roomNumber ? (
                <Badge variant="success" className="font-[var(--font-mono)]">
                  {slot.roomNumber}
                </Badge>
              ) : (
                <Badge variant="warning">{tDetail('assign.unassignedBadge')}</Badge>
              )}
              <span className="font-[var(--font-mono)] text-[var(--color-text-secondary)]">
                {formatDisplayDate(slot.arrivalAt)} – {formatDisplayDate(slot.departureAt)} ({slot.nights})
              </span>
            </div>
            <Badge variant="brand" size="sm">
              {tDetail(`statuses.${slot.status}`)}
            </Badge>
          </div>

          {isInHouse ? (
            <div
              role="status"
              data-testid="edit-room-inhouse-lock"
              className="flex items-start gap-2 rounded-[var(--radius-sm)] border border-[var(--color-warning-200)] bg-[var(--color-warning-50)] px-3 py-2.5 text-[var(--text-sm)] font-medium text-[var(--color-warning-800)]"
            >
              <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t('inHouseHint')}</span>
            </div>
          ) : null}

          {!isInHouse && slot.roomId && roomClassChanged ? (
            <div
              role="alert"
              data-testid="edit-room-class-warning"
              className="flex items-start gap-2 rounded-[var(--radius-sm)] border border-[var(--color-warning-200)] bg-[var(--color-warning-50)] px-3 py-2.5 text-xs font-medium text-[var(--color-warning-800)]"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                {t('classChangeWarning', {
                  room: slot.roomNumber ?? '—',
                  oldClass: slot.roomClassCode,
                })}
              </span>
            </div>
          ) : null}

          {formError ? (
            <div
              role="alert"
              data-testid="edit-room-error"
              className="flex items-start gap-2 rounded-[var(--radius-sm)] border border-[var(--color-danger-200)] bg-[var(--color-danger-50)] px-3 py-2.5 text-[var(--text-sm)] font-medium text-[var(--color-danger-700)]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{formError}</span>
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label={t('arrivalDateLabel')} htmlFor="edit-room-arrival-date" required>
              <DatePicker
                id="edit-room-arrival-date"
                value={arrivalDate || null}
                onValueChange={(next) => {
                  setArrivalDate(next ?? '');
                  setFormError(null);
                }}
                clearable={false}
                locale={locale}
                disabled={controlsDisabled}
              />
            </FormField>

            <FormField label={t('arrivalTimeLabel')} htmlFor="edit-room-arrival-time" required>
              <Input
                id="edit-room-arrival-time"
                data-testid="edit-room-arrival-time"
                type="time"
                value={arrivalTime}
                onChange={(e) => {
                  setArrivalTime(e.target.value);
                  setFormError(null);
                }}
                disabled={controlsDisabled}
              />
            </FormField>

            <FormField label={t('departureDateLabel')} htmlFor="edit-room-departure-date" required>
              <DatePicker
                id="edit-room-departure-date"
                value={departureDate || null}
                onValueChange={(next) => {
                  setDepartureDate(next ?? '');
                  setFormError(null);
                }}
                clearable={false}
                locale={locale}
                disabled={controlsDisabled}
              />
            </FormField>

            <FormField label={t('departureTimeLabel')} htmlFor="edit-room-departure-time" required>
              <Input
                id="edit-room-departure-time"
                data-testid="edit-room-departure-time"
                type="time"
                value={departureTime}
                onChange={(e) => {
                  setDepartureTime(e.target.value);
                  setFormError(null);
                }}
                disabled={controlsDisabled}
              />
            </FormField>
          </div>

          <FormField label={t('roomClassLabel')} htmlFor="edit-room-class-select" required>
            <Select
              id="edit-room-class-select"
              value={roomClassId}
              onValueChange={(v) => {
                if (v) setRoomClassId(v);
                setFormError(null);
              }}
              disabled={controlsDisabled}
              options={catalog.roomClasses.map((rc) => ({
                value: rc.id,
                label: `${rc.code} — ${rc.name} (${formatVnd(rc.rackRateVnd)} ₫)`,
              }))}
            />
          </FormField>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <FormField label={t('adultsLabel')} htmlFor="edit-room-adults">
              <NumberInput
                id="edit-room-adults"
                data-testid="edit-room-adults"
                min={0}
                max={20}
                showSteppers
                value={adults}
                onValueChange={(val) => setAdults(val ?? 0)}
                disabled={controlsDisabled}
              />
            </FormField>

            <FormField label={t('childrenLabel')} htmlFor="edit-room-children">
              <NumberInput
                id="edit-room-children"
                data-testid="edit-room-children"
                min={0}
                max={20}
                showSteppers
                value={children}
                onValueChange={(val) => setChildren(val ?? 0)}
                disabled={controlsDisabled}
              />
            </FormField>

            <FormField label={t('breakfastLabel')} htmlFor="edit-room-breakfast">
              <NumberInput
                id="edit-room-breakfast"
                data-testid="edit-room-breakfast"
                min={0}
                max={40}
                showSteppers
                value={breakfast}
                onValueChange={(val) => setBreakfast(val ?? 0)}
                disabled={controlsDisabled}
              />
            </FormField>
          </div>

          <div
            data-testid="edit-room-quote-preview"
            className="space-y-2 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-muted)] p-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold uppercase tracking-wide text-[var(--color-text-secondary)]">
                {t('quoteTitle')}
              </span>
              <span className="font-[var(--font-mono)] text-[var(--color-text-muted)]">
                {t('nightsCount', { count: previewSummary.nightsCount })}
              </span>
            </div>

            {quoteQuery.isFetching ? (
              <div className="text-xs text-[var(--color-text-muted)]">{t('quoteLoading')}</div>
            ) : quoteQuery.isError ? (
              <div className="text-xs text-[var(--color-danger-600)]">{t('quoteError')}</div>
            ) : null}

            <div className="grid grid-cols-1 gap-2 pt-1 text-xs sm:grid-cols-3">
              <div>
                <div className="text-[var(--color-text-muted)]">{t('currentTotalLabel')}</div>
                <div
                  data-testid="edit-room-current-total"
                  className="font-[var(--font-mono)] text-sm font-semibold tabular-nums"
                >
                  {formatVnd(slot.totalVnd)} ₫
                </div>
              </div>
              <div>
                <div className="text-[var(--color-text-muted)]">{t('newTotalLabel')}</div>
                <div
                  data-testid="edit-room-new-total"
                  className="font-[var(--font-mono)] text-sm font-bold text-[var(--color-brand-700)] tabular-nums"
                >
                  {formatVnd(previewSummary.newTotalVnd)} ₫
                </div>
              </div>
              <div>
                <div className="text-[var(--color-text-muted)]">{t('deltaLabel')}</div>
                <div
                  data-testid="edit-room-delta-total"
                  className="font-[var(--font-mono)] text-sm font-semibold tabular-nums"
                >
                  {previewSummary.deltaVnd >= 0 ? '+' : ''}
                  {formatVnd(previewSummary.deltaVnd)} ₫
                </div>
              </div>
            </div>

            {slot.discountPercent > 0 || slot.discountAmountVnd > 0 ? (
              <div className="text-[11px] text-[var(--color-text-muted)]">
                {t('discountAppliedHint')}
              </div>
            ) : null}
          </div>
        </DialogBody>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={updateRoomMutation.isPending}
          >
            {tCommon('cancel')}
          </Button>
          <Button
            type="submit"
            variant="primary"
            disabled={controlsDisabled || assignedClassChangeBlocked}
            loading={updateRoomMutation.isPending}
            data-testid="edit-room-submit"
          >
            {tDetail('actions.saveEditRoom')}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
