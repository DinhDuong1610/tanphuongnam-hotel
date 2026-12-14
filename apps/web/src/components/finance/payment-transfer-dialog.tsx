'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import type { Folio, Invoice, Reservation } from '@tpn/contracts';
import {
  Button,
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
  formatVnd,
  toast,
} from '@tpn/ui';
import { AlertCircle } from 'lucide-react';
import { useAppLocale } from '@/i18n/locale-provider';
import {
  formatApiErrorMessage,
  useCreatePaymentTransfer,
  useReservationsSearch,
} from '@/lib/api';
import { computeMaxTransferableVnd } from './finance-helpers';

export interface PaymentTransferDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  reservation: Reservation;
  folio: Folio;
  paidInvoices: readonly Invoice[];
  initialFromRoomId?: string;
}

export function PaymentTransferDialog({
  open,
  onOpenChange,
  reservation,
  folio,
  paidInvoices,
  initialFromRoomId,
}: PaymentTransferDialogProps) {
  const tRoot = useTranslations('common');
  const [busy, setBusy] = React.useState(false);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!busy) onOpenChange(next);
      }}
    >
      <DialogContent
        size="md"
        closeLabel={tRoot('close')}
        data-testid="payment-transfer-dialog"
      >
        {open ? (
          <PaymentTransferDialogBody
            key={`${reservation.id}-${initialFromRoomId ?? 'default'}`}
            onOpenChange={onOpenChange}
            reservation={reservation}
            folio={folio}
            paidInvoices={paidInvoices}
            initialFromRoomId={initialFromRoomId}
            onBusyChange={setBusy}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function PaymentTransferDialogBody({
  onOpenChange,
  reservation,
  folio,
  paidInvoices,
  initialFromRoomId,
  onBusyChange,
}: Omit<PaymentTransferDialogProps, 'open'> & { onBusyChange: (busy: boolean) => void }) {
  const t = useTranslations('finance.transfer');
  const tCommon = useTranslations('finance.common');
  const tRoot = useTranslations('common');
  const tErrors = useTranslations('apiErrors');
  const { locale } = useAppLocale();

  const createTransfer = useCreatePaymentTransfer();

  const { transferableRooms, transferCalcError } = React.useMemo(() => {
    let calcError: string | null = null;
    const rooms = folio.rooms
      .map((fr) => {
        const slot = reservation.rooms.find((r) => r.id === fr.reservationRoomId);
        if (!slot || slot.status === 'CANCELLED' || slot.status === 'NO_SHOW') return null;
        const roomLines = folio.lines.filter((l) => l.reservationRoomId === fr.reservationRoomId);
        try {
          const maxVnd = computeMaxTransferableVnd(fr, roomLines, paidInvoices);
          return {
            room: fr,
            slot,
            maxVnd,
          };
        } catch (err) {
          calcError ??= formatApiErrorMessage(err, tErrors, { context: 'finance', locale });
          return {
            room: fr,
            slot,
            maxVnd: 0,
          };
        }
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item));

    return { transferableRooms: rooms, transferCalcError: calcError };
  }, [folio.lines, folio.rooms, locale, paidInvoices, reservation.rooms, tErrors]);

  const initialFrom =
    initialFromRoomId && transferableRooms.some((x) => x.room.reservationRoomId === initialFromRoomId)
      ? initialFromRoomId
      : (transferableRooms.find((x) => x.maxVnd > 0) ?? transferableRooms[0])?.room.reservationRoomId ?? '';
  const initialMaxVnd =
    transferableRooms.find((x) => x.room.reservationRoomId === initialFrom)?.maxVnd ?? 0;

  const [fromRoomId, setFromRoomId] = React.useState<string>(initialFrom);
  const [targetSearch, setTargetSearch] = React.useState<string>('');
  const [toReservationId, setToReservationId] = React.useState<string>('');
  const [amountVnd, setAmountVnd] = React.useState<number | null>(
    initialMaxVnd > 0 ? initialMaxVnd : null,
  );
  const [formError, setFormError] = React.useState<string | null>(null);

  const searchQuery = useReservationsSearch({
    code: targetSearch.trim() || undefined,
    page: 1,
    pageSize: 30,
  });

  const targetOptions = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const item of searchQuery.data?.items ?? []) {
      if (item.reservationId === reservation.id) continue;
      if (item.status === 'CANCELLED' || item.status === 'NO_SHOW') continue;
      if (!map.has(item.reservationId)) {
        const label = [
          item.code,
          item.guestName ?? item.bookerName ?? item.groupCode ?? '',
          item.roomNumber ? `P.${item.roomNumber}` : item.roomClassCode,
        ]
          .filter(Boolean)
          .join(' · ');
        map.set(item.reservationId, label);
      }
    }
    return Array.from(map.entries()).map(([value, label]) => ({ value, label }));
  }, [reservation.id, searchQuery.data?.items]);

  const selectedSource = transferableRooms.find(
    (x) => x.room.reservationRoomId === fromRoomId,
  );
  const maxTransferable = selectedSource?.maxVnd ?? 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fromRoomId) {
      setFormError(t('sourceRoomRequired'));
      return;
    }
    if (!toReservationId) {
      setFormError(t('targetReservationRequired'));
      return;
    }
    if (amountVnd === null || !Number.isInteger(amountVnd) || amountVnd <= 0) {
      setFormError(t('invalidAmount'));
      return;
    }
    if (amountVnd > maxTransferable) {
      setFormError(t('amountExceedsLimit', { max: formatVnd(maxTransferable) }));
      return;
    }

    setFormError(null);
    onBusyChange(true);
    try {
      await createTransfer.mutateAsync({
        sourceReservationId: reservation.id,
        input: {
          fromReservationRoomId: fromRoomId,
          toReservationId,
          amountVnd,
        },
      });
      toast({ title: t('createSuccess'), variant: 'success' });
      onOpenChange(false);
    } catch (err) {
      setFormError(formatApiErrorMessage(err, tErrors, { context: 'finance', locale }));
    } finally {
      onBusyChange(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)}>
          <DialogHeader>
            <DialogTitle>{t('dialogTitle')}</DialogTitle>
            <DialogDescription>{t('dialogDesc')}</DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-3">
            {formError || transferCalcError ? (
              <div
                role="alert"
                data-testid="transfer-dialog-error"
                className="flex items-start gap-2 rounded-[var(--radius-sm)] border border-[var(--color-danger-200)] bg-[var(--color-danger-50)] px-3 py-2 text-xs font-medium text-[var(--color-danger-700)]"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{formError ?? transferCalcError}</span>
              </div>
            ) : null}

            <FormField label={t('sourceRoomLabel')} required htmlFor="tr-source-room">
              <Select
                id="tr-source-room"
                value={fromRoomId || null}
                onValueChange={(v) => {
                  const nextId = v ?? '';
                  setFromRoomId(nextId);
                  const found = transferableRooms.find((x) => x.room.reservationRoomId === nextId);
                  setAmountVnd(found && found.maxVnd > 0 ? found.maxVnd : null);
                }}
                options={transferableRooms.map((x) => ({
                  value: x.room.reservationRoomId,
                  label: `${x.room.roomNumber ? `${tCommon('room')} ${x.room.roomNumber}` : x.slot.roomClassCode} · ${t('maxTransferLabel', { amount: formatVnd(x.maxVnd) })}`,
                }))}
              />
            </FormField>

            <FormField label={t('searchTargetLabel')} htmlFor="tr-target-search">
              <Input
                id="tr-target-search"
                data-testid="transfer-target-search"
                value={targetSearch}
                onChange={(e) => setTargetSearch(e.target.value)}
                placeholder={t('searchTargetPlaceholder')}
              />
            </FormField>

            <FormField label={t('targetReservationLabel')} required htmlFor="tr-target-select">
              <Select
                id="tr-target-select"
                value={toReservationId || null}
                onValueChange={(v) => setToReservationId(v ?? '')}
                placeholder={t('targetReservationPlaceholder')}
                options={targetOptions}
              />
            </FormField>

            <FormField label={t('amountLabel')} required htmlFor="tr-amount">
              <div className="flex items-center gap-2">
                <MoneyInput
                  id="tr-amount"
                  data-testid="transfer-amount-input"
                  currency="VND"
                  min={1}
                  value={amountVnd}
                  onValueChange={setAmountVnd}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={maxTransferable <= 0}
                  onClick={() => setAmountVnd(maxTransferable)}
                >
                  {t('maxBtn')}
                </Button>
              </div>
            </FormField>
          </DialogBody>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={createTransfer.isPending}
              onClick={() => onOpenChange(false)}
            >
              {tRoot('cancel')}
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={maxTransferable <= 0}
              loading={createTransfer.isPending}
              data-testid="transfer-submit-btn"
            >
              {t('submitBtn')}
            </Button>
      </DialogFooter>
    </form>
  );
}
