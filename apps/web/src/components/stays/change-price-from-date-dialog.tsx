'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import { Usd, type CatalogResponse, type ReservationRoom } from '@tpn/contracts';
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
  MoneyInput,
  Select,
  Switch,
  cn,
  formatDisplayDate,
  formatVnd,
  toast,
} from '@tpn/ui';
import { AlertCircle, BadgeDollarSign } from 'lucide-react';
import { useAppLocale } from '@/i18n/locale-provider';
import { formatApiErrorMessage, useUpdateReservationRoom } from '@/lib/api';
import { calculateRepricePreview } from './stay-helpers';

export interface ChangePriceFromDateDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  reservationId: string;
  slot: ReservationRoom | null;
  catalog: CatalogResponse;
  onUpdated?: (updated: ReservationRoom) => void;
}

function ChangePriceDialogForm({
  onOpenChange,
  reservationId,
  slot,
  catalog,
  onUpdated,
}: {
  onOpenChange: (open: boolean) => void;
  reservationId: string;
  slot: ReservationRoom;
  catalog: CatalogResponse;
  onUpdated?: (updated: ReservationRoom) => void;
}) {
  const t = useTranslations('stays.reprice');
  const tErrors = useTranslations('apiErrors');
  const tCommon = useTranslations('common');
  const { locale } = useAppLocale();

  const updateRoomMutation = useUpdateReservationRoom(reservationId);

  const validStayDates = React.useMemo(
    () => slot.roomNights.map((n) => n.stayDate).sort(),
    [slot.roomNights],
  );
  const minStayDate = validStayDates[0];
  const maxStayDate = validStayDates[validStayDates.length - 1];

  const [priceFromDate, setPriceFromDate] = React.useState<string>(() => minStayDate ?? '');
  const [priceTypeId, setPriceTypeId] = React.useState<string>(() => slot.priceTypeId);
  const [fixedPrice, setFixedPrice] = React.useState<boolean>(() => {
    const currentPt = catalog.priceTypes.find((pt) => pt.id === slot.priceTypeId);
    return !currentPt?.isFoc;
  });
  const [manualVnd, setManualVnd] = React.useState<number | null>(() => {
    const sortedNights = [...slot.roomNights].sort((a, b) => a.stayDate.localeCompare(b.stayDate));
    return sortedNights[0]?.priceVnd ?? 0;
  });
  const [manualUsd, setManualUsd] = React.useState<string>(() => {
    const sortedNights = [...slot.roomNights].sort((a, b) => a.stayDate.localeCompare(b.stayDate));
    return sortedNights[0]?.priceUsd ?? '0.00';
  });
  const [formError, setFormError] = React.useState<string | null>(null);

  const selectedPriceType = React.useMemo(
    () => catalog.priceTypes.find((pt) => pt.id === priceTypeId),
    [catalog.priceTypes, priceTypeId],
  );
  const isFoc = Boolean(selectedPriceType?.isFoc);
  const roomClass = React.useMemo(
    () => catalog.roomClasses.find((rc) => rc.id === slot.roomClassId),
    [catalog.roomClasses, slot.roomClassId],
  );

  const preview = React.useMemo(
    () =>
      calculateRepricePreview({
        slot,
        priceFromDate,
        priceTypeId,
        fixedPrice,
        manualPriceVnd: manualVnd,
        manualPriceUsd: manualUsd,
        catalog,
      }),
    [catalog, fixedPrice, manualUsd, manualVnd, priceFromDate, priceTypeId, slot],
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!priceFromDate || !validStayDates.includes(priceFromDate)) {
      setFormError(t('invalidDateError'));
      return;
    }

    const effectiveFixed = !isFoc && fixedPrice;
    if (effectiveFixed) {
      if (manualVnd === null || manualVnd < 0 || !Number.isInteger(manualVnd)) {
        setFormError(t('invalidVndError'));
        return;
      }
      const trimmedUsd = manualUsd.trim();
      if (trimmedUsd.length > 0) {
        if (trimmedUsd.startsWith('-') || !Usd.safeParse(trimmedUsd).success) {
          setFormError(t('invalidUsdError'));
          return;
        }
      }
    }

    setFormError(null);
    try {
      const trimmedUsd = manualUsd.trim();
      const updated = await updateRoomMutation.mutateAsync({
        rid: slot.id,
        input: {
          priceFromDate,
          priceTypeId,
          fixedPrice: effectiveFixed,
          ...(effectiveFixed
            ? {
                priceVnd: manualVnd ?? 0,
                priceUsd: trimmedUsd.length > 0 ? trimmedUsd : null,
              }
            : {}),
        },
      });
      toast({
        title: t('successToast', { date: formatDisplayDate(priceFromDate) }),
        variant: 'success',
      });
      onOpenChange(false);
      onUpdated?.(updated);
    } catch (err) {
      setFormError(
        formatApiErrorMessage(err, tErrors, {
          context: 'reprice',
          locale,
        }),
      );
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate>
      <DialogBody className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] px-3 py-2 text-xs">
          <span className="font-medium text-[var(--color-text)]">
            {t('stayWindowInfo', {
              room: slot.roomNumber ?? '—',
              roomClass: slot.roomClassCode,
              from: formatDisplayDate(slot.arrivalAt),
              to: formatDisplayDate(slot.departureAt),
              nights: slot.nights,
            })}
          </span>
          <Badge variant="outline" size="sm" className="font-[var(--font-mono)]">
            {slot.roomClassCode}
          </Badge>
        </div>

        {formError ? (
          <div
            role="alert"
            data-testid="reprice-error"
            className="flex items-start gap-2 rounded-[var(--radius-sm)] border border-[var(--color-danger-200)] bg-[var(--color-danger-50)] px-3 py-2.5 text-[var(--text-sm)] font-medium text-[var(--color-danger-700)]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{formError}</span>
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <FormField label={t('priceFromDateLabel')} htmlFor="reprice-from-date" required>
            <DatePicker
              id="reprice-from-date"
              value={priceFromDate || null}
              onValueChange={(nextIso) => {
                if (nextIso) {
                  setPriceFromDate(nextIso);
                  setFormError(null);
                }
              }}
              minDate={minStayDate}
              maxDate={maxStayDate}
              clearable={false}
              locale={locale}
            />
          </FormField>

          <FormField label={t('priceTypeLabel')} htmlFor="reprice-price-type" required>
            <Select
              id="reprice-price-type"
              value={priceTypeId || null}
              onValueChange={(v) => setPriceTypeId(v ?? '')}
              options={catalog.priceTypes.map((pt) => ({
                value: pt.id,
                label: pt.name,
              }))}
            />
          </FormField>
        </div>

        {validStayDates.length > 1 ? (
          <div className="flex flex-wrap gap-1.5">
            {validStayDates.map((dIso) => (
              <button
                key={dIso}
                type="button"
                data-testid={`reprice-night-pill-${dIso}`}
                onClick={() => {
                  setPriceFromDate(dIso);
                  setFormError(null);
                }}
                className={cn(
                  'rounded-[var(--radius-sm)] border px-2 py-1 font-[var(--font-mono)] text-xs transition-colors cursor-pointer',
                  priceFromDate === dIso
                    ? 'border-[var(--color-brand)] bg-[var(--color-brand-50)] font-semibold text-[var(--color-brand-700)]'
                    : 'border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-hover)]',
                )}
              >
                {formatDisplayDate(dIso)}
              </button>
            ))}
          </div>
        ) : null}

        {isFoc ? (
          <div className="rounded-[var(--radius-sm)] border border-[var(--color-info-200)] bg-[var(--color-info-50)] px-3 py-2 text-xs text-[var(--color-info-700)]">
            {t('focNotice')}
          </div>
        ) : (
          <div className="space-y-3 rounded-[var(--radius-sm)] border border-[var(--color-border-subtle)] p-3">
            <Switch
              id="reprice-fixed-switch"
              data-testid="reprice-fixed-switch"
              label={t('fixedPriceLabel')}
              description={t('fixedPriceHint', {
                rate: formatVnd(roomClass?.rackRateVnd ?? 0),
              })}
              checked={fixedPrice}
              onCheckedChange={setFixedPrice}
            />

            {fixedPrice ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <FormField label={t('newPriceVndLabel')} htmlFor="reprice-vnd-input" required>
                  <MoneyInput
                    id="reprice-vnd-input"
                    data-testid="reprice-vnd-input"
                    currency="VND"
                    min={0}
                    value={manualVnd}
                    onValueChange={setManualVnd}
                  />
                </FormField>
                <FormField label={t('newPriceUsdLabel')} htmlFor="reprice-usd-input">
                  <Input
                    id="reprice-usd-input"
                    data-testid="reprice-usd-input"
                    value={manualUsd}
                    onChange={(e) => setManualUsd(e.target.value)}
                    className="text-right font-[var(--font-mono)] tabular-nums"
                  />
                </FormField>
              </div>
            ) : null}
          </div>
        )}

        <div
          data-testid="reprice-preview"
          className="space-y-2.5 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-muted)] p-3"
        >
          <div className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-secondary)]">
            {t('previewTitle')}
          </div>

          <div className="max-h-48 overflow-auto rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)]">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--color-border)] bg-[var(--color-surface-muted)] text-[11px] font-semibold uppercase text-[var(--color-text-secondary)]">
                  <th scope="col" className="px-2.5 py-1.5">{t('colNight')}</th>
                  <th scope="col" className="px-2.5 py-1.5 text-right">{t('colOldPrice')}</th>
                  <th scope="col" className="px-2.5 py-1.5 text-right">{t('colNewPrice')}</th>
                  <th scope="col" className="px-2.5 py-1.5 text-center">{t('colEffect')}</th>
                </tr>
              </thead>
              <tbody>
                {preview.nights.map((n) => (
                  <tr
                    key={n.stayDate}
                    data-testid={`preview-night-${n.stayDate}`}
                    className="border-b border-[var(--color-border-subtle)] last:border-b-0"
                  >
                    <td className="px-2.5 py-1.5 font-[var(--font-mono)] tabular-nums">
                      {formatDisplayDate(n.stayDate)}
                    </td>
                    <td
                      className={cn(
                        'px-2.5 py-1.5 text-right font-[var(--font-mono)] tabular-nums',
                        n.updated &&
                          n.oldPriceVnd !== n.newPriceVnd &&
                          'text-[var(--color-text-muted)] line-through',
                      )}
                    >
                      {formatVnd(n.oldPriceVnd)} ₫
                    </td>
                    <td
                      className={cn(
                        'px-2.5 py-1.5 text-right font-[var(--font-mono)] font-semibold tabular-nums',
                        n.updated
                          ? 'text-[var(--color-brand-700)]'
                          : 'text-[var(--color-text)]',
                      )}
                    >
                      {formatVnd(n.newPriceVnd)} ₫
                    </td>
                    <td className="px-2.5 py-1.5 text-center">
                      <Badge variant={n.updated ? 'brand' : 'default'} size="sm">
                        {n.updated ? t('updatedTag') : t('keptTag')}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 gap-2 border-t border-[var(--color-border-subtle)] pt-2 text-xs sm:grid-cols-3">
            <div>
              <div className="text-[var(--color-text-muted)]">{t('oldTotalLabel')}</div>
              <div
                data-testid="reprice-old-total"
                className="font-[var(--font-mono)] text-sm font-semibold tabular-nums"
              >
                {formatVnd(preview.oldTotalVnd)} ₫
              </div>
            </div>
            <div>
              <div className="text-[var(--color-text-muted)]">{t('newTotalLabel')}</div>
              <div
                data-testid="reprice-new-total"
                className="font-[var(--font-mono)] text-sm font-bold text-[var(--color-brand-700)] tabular-nums"
              >
                {formatVnd(preview.newTotalVnd)} ₫
              </div>
            </div>
            <div>
              <div className="text-[var(--color-text-muted)]">{t('deltaLabel')}</div>
              <div
                data-testid="reprice-delta"
                className={cn(
                  'font-[var(--font-mono)] text-sm font-semibold tabular-nums',
                  preview.deltaVnd > 0
                    ? 'text-[var(--color-success-700)]'
                    : preview.deltaVnd < 0
                      ? 'text-[var(--color-danger-700)]'
                      : 'text-[var(--color-text-muted)]',
                )}
              >
                {preview.deltaVnd > 0 ? '+' : ''}
                {formatVnd(preview.deltaVnd)} ₫
              </div>
            </div>
          </div>
        </div>
      </DialogBody>

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          onClick={() => onOpenChange(false)}
          disabled={updateRoomMutation.isPending}
          data-testid="reprice-cancel"
        >
          {tCommon('cancel')}
        </Button>
        <Button
          type="submit"
          variant="primary"
          loading={updateRoomMutation.isPending}
          data-testid="reprice-submit"
        >
          {updateRoomMutation.isPending ? t('submitting') : t('submit')}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function ChangePriceFromDateDialog({
  open,
  onOpenChange,
  reservationId,
  slot,
  catalog,
  onUpdated,
}: ChangePriceFromDateDialogProps) {
  const t = useTranslations('stays.reprice');
  const tCommon = useTranslations('common');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        size="lg"
        closeLabel={tCommon('close')}
        data-testid="reprice-from-date-dialog"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <BadgeDollarSign className="h-4 w-4 text-[var(--color-brand)]" aria-hidden="true" />
            <span>{t('title')}</span>
          </DialogTitle>
          <DialogDescription>{t('desc')}</DialogDescription>
        </DialogHeader>

        {open && slot ? (
          <ChangePriceDialogForm
            key={slot.id}
            onOpenChange={onOpenChange}
            reservationId={reservationId}
            slot={slot}
            catalog={catalog}
            onUpdated={onUpdated}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
