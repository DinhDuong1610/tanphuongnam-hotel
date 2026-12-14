'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import type { CatalogResponse, Deposit } from '@tpn/contracts';
import { Badge, Spinner, formatDisplayDateTime, formatVnd } from '@tpn/ui';
import { useAppLocale } from '@/i18n/locale-provider';
import { depositsApi, formatApiErrorMessage, useDepositPrintHtml, useReservation } from '@/lib/api';
import { PrintPreviewDialog } from './print-preview-dialog';

export interface DepositPrintDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  deposit: Deposit | null;
  reservationCode?: string | null;
  catalog: CatalogResponse;
}

export function DepositPrintDialog({
  open,
  onOpenChange,
  deposit,
  reservationCode,
  catalog,
}: DepositPrintDialogProps) {
  const t = useTranslations('finance.print');
  const tCommon = useTranslations('finance.common');
  const tRoot = useTranslations('common');
  const tErrors = useTranslations('apiErrors');
  const { locale } = useAppLocale();

  const htmlQuery = useDepositPrintHtml(deposit?.id ?? '', {
    enabled: open && Boolean(deposit?.id),
  });
  const serverHtmlUrl = deposit ? depositsApi.printHtmlUrl(deposit.id) : null;

  const reservationQuery = useReservation(deposit?.reservationId ?? '', {
    enabled: open && htmlQuery.isError && !reservationCode && Boolean(deposit?.reservationId),
  });
  const displayResCode =
    reservationCode ?? reservationQuery.data?.code ?? deposit?.reservationId.slice(0, 8) ?? '—';

  const methodName = deposit
    ? catalog.paymentMethods.find((m) => m.id === deposit.paymentMethodId)?.name ?? '—'
    : '—';

  return (
    <PrintPreviewDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('depositTitle', { code: deposit?.code ?? '—' })}
      description={t('depositPreviewDesc')}
      serverHtml={htmlQuery.data ?? null}
      serverHtmlUrl={serverHtmlUrl}
      iframeTestId="deposit-print-iframe"
      testId="deposit-print-dialog"
    >
      {htmlQuery.isLoading ? (
        <div className="flex min-h-[240px] flex-col items-center justify-center gap-2">
          <Spinner size="md" />
          <span className="text-xs text-slate-500">{tRoot('loading')}</span>
        </div>
      ) : !deposit ? null : (
        <div className="space-y-5 text-[13px] leading-relaxed" data-testid="deposit-print-sheet">
          {htmlQuery.isError ? (
            <div
              role="alert"
              data-print-hidden="true"
              data-testid="deposit-print-error"
              className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900"
            >
              {t('serverFallbackNotice')} ({formatApiErrorMessage(htmlQuery.error, tErrors, { context: 'finance', locale })})
            </div>
          ) : null}
          <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-slate-800 pb-4">
            <div>
              <h2 className="text-base font-bold uppercase tracking-wide text-slate-900">
                {tCommon('hotelHeaderName')}
              </h2>
              <p className="text-xs text-slate-600">{tCommon('hotelHeaderAddress')}</p>
              <p className="text-xs text-slate-600">{tCommon('hotelHeaderPhone')}</p>
            </div>
            <div className="text-right">
              <div className="text-lg font-bold uppercase tracking-wide text-slate-900">
                {t('depositHeading')}
              </div>
              <div className="font-[var(--font-mono)] text-sm font-bold">
                {t('slipNo')}: {deposit.code}
              </div>
              <div className="text-xs text-slate-600">
                {t('receivedAtLabel')}: {formatDisplayDateTime(deposit.receivedAt)}
              </div>
              {deposit.status === 'CANCELLED' ? (
                <Badge variant="danger" className="mt-1">
                  {t('cancelledStamp')}
                </Badge>
              ) : null}
            </div>
          </div>

          {deposit.status === 'CANCELLED' ? (
            <div className="rounded border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800">
              <strong>{t('cancelledNotice')}:</strong> {deposit.cancelReason ?? '—'} ·{' '}
              {deposit.cancelledByName ?? '—'} (
              {deposit.cancelledAt ? formatDisplayDateTime(deposit.cancelledAt) : '—'})
            </div>
          ) : null}

          <div className="space-y-2 rounded border border-slate-300 p-4">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <span className="text-slate-500">{t('reservationCodeLabel')}: </span>
                <strong className="font-[var(--font-mono)]">
                  {displayResCode}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">{tCommon('paymentMethod')}: </span>
                <strong>{methodName}</strong>
              </div>
              <div>
                <span className="text-slate-500">{t('collectedAmountLabel')}: </span>
                <strong className="font-[var(--font-mono)] text-sm">
                  {deposit.currencyCode === 'USD'
                    ? `$${deposit.amountUsd} (×${formatVnd(deposit.exchangeRate)} = ${formatVnd(deposit.amountVnd)} ₫)`
                    : `${formatVnd(deposit.amountVnd)} ₫`}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">{t('availableAmountLabel')}: </span>
                <strong className="font-[var(--font-mono)]">
                  {formatVnd(deposit.availableVnd)} ₫
                </strong>
              </div>
              {deposit.refundAmount > 0 || deposit.refundAmountUsd !== '0.00' ? (
                <div className="sm:col-span-2">
                  <span className="text-slate-500">{t('refundedAmountLabel')}: </span>
                  <span className="font-[var(--font-mono)] font-semibold">
                    {deposit.currencyCode === 'USD'
                      ? `$${deposit.refundAmountUsd}`
                      : `${formatVnd(deposit.refundAmount)} ₫`}
                  </span>
                  {deposit.refundedByName ? (
                    <span className="ml-2 text-xs text-slate-600">
                      ({deposit.refundedByName} ·{' '}
                      {deposit.refundedAt ? formatDisplayDateTime(deposit.refundedAt) : '—'})
                    </span>
                  ) : null}
                </div>
              ) : null}
              <div className="sm:col-span-2">
                <span className="text-slate-500">{tCommon('note')}: </span>
                <span>{deposit.note ?? '—'}</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-8 pt-6 text-center text-xs">
            <div>
              <div className="font-bold uppercase">{tCommon('customerSignature')}</div>
              <div className="mt-14" />
            </div>
            <div>
              <div className="font-bold uppercase">{tCommon('cashierSignature')}</div>
              <div className="mt-14 font-semibold text-slate-800">
                {deposit.cashierName ?? deposit.createdByName ?? ''}
              </div>
            </div>
          </div>
        </div>
      )}
    </PrintPreviewDialog>
  );
}
