'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import type { CatalogResponse, PaymentVoucher } from '@tpn/contracts';
import { Badge, Spinner, formatDisplayDate, formatDisplayDateTime, formatVnd } from '@tpn/ui';
import { useAppLocale } from '@/i18n/locale-provider';
import { formatApiErrorMessage, paymentVouchersApi, useVoucherPrintHtml } from '@/lib/api';
import { PrintPreviewDialog } from './print-preview-dialog';

export interface VoucherPrintDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  voucher: PaymentVoucher | null;
  catalog: CatalogResponse;
}

export function VoucherPrintDialog({
  open,
  onOpenChange,
  voucher,
  catalog,
}: VoucherPrintDialogProps) {
  const t = useTranslations('finance.print');
  const tCommon = useTranslations('finance.common');
  const tRoot = useTranslations('common');
  const tErrors = useTranslations('apiErrors');
  const { locale } = useAppLocale();

  const htmlQuery = useVoucherPrintHtml(voucher?.id ?? '', {
    enabled: open && Boolean(voucher?.id),
  });
  const serverHtmlUrl = voucher ? paymentVouchersApi.printHtmlUrl(voucher.id) : null;

  const methodName = voucher
    ? catalog.paymentMethods.find((m) => m.id === voucher.paymentMethodId)?.name ?? '—'
    : '—';
  const reasonName = voucher
    ? catalog.voucherReasons.find((r) => r.id === voucher.reasonId)?.name ?? '—'
    : '—';

  const isRemoved = Boolean(voucher?.deletedAt || voucher?.cancelledAt);

  return (
    <PrintPreviewDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('voucherTitle', { code: voucher?.code ?? '—' })}
      description={t('voucherPreviewDesc')}
      serverHtml={htmlQuery.data ?? null}
      serverHtmlUrl={serverHtmlUrl}
      iframeTestId="voucher-print-iframe"
      testId="voucher-print-dialog"
    >
      {htmlQuery.isLoading ? (
        <div className="flex min-h-[240px] flex-col items-center justify-center gap-2">
          <Spinner size="md" />
          <span className="text-xs text-slate-500">{tRoot('loading')}</span>
        </div>
      ) : !voucher ? null : (
        <div className="space-y-5 text-[13px] leading-relaxed" data-testid="voucher-print-sheet">
          {htmlQuery.isError ? (
            <div
              role="alert"
              data-print-hidden="true"
              data-testid="voucher-print-error"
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
                {t('voucherHeading')}
              </div>
              <div className="font-[var(--font-mono)] text-sm font-bold">
                {t('slipNo')}: {voucher.code}
              </div>
              <div className="text-xs text-slate-600">
                {t('accountingDateLabel')}: {formatDisplayDate(voucher.accountingDate)}
              </div>
              <div className="text-xs text-slate-600">
                {tCommon('createdAt')}: {formatDisplayDateTime(voucher.createdAt)}
              </div>
              {isRemoved ? (
                <Badge variant="danger" className="mt-1">
                  {voucher.deletedAt ? t('deletedStamp') : t('cancelledStamp')}
                </Badge>
              ) : null}
            </div>
          </div>

          {isRemoved ? (
            <div className="rounded border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800">
              <strong>{t('cancelledNotice')}:</strong> {voucher.cancelReason ?? '—'} ·{' '}
              {voucher.deletedByName ?? voucher.cancelledByName ?? '—'} (
              {formatDisplayDateTime(voucher.deletedAt ?? voucher.cancelledAt)})
            </div>
          ) : null}

          <div className="space-y-2 rounded border border-slate-300 p-4">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <span className="text-slate-500">{t('receiverLabel')}: </span>
                <strong>{voucher.receiver}</strong>
              </div>
              <div>
                <span className="text-slate-500">{tCommon('paymentMethod')}: </span>
                <strong>{methodName}</strong>
              </div>
              <div className="sm:col-span-2">
                <span className="text-slate-500">{t('addressLabel')}: </span>
                <span>{voucher.address ?? '—'}</span>
              </div>
              <div className="sm:col-span-2">
                <span className="text-slate-500">{t('voucherReasonLabel')}: </span>
                <strong>{reasonName}</strong>
              </div>
              <div className="sm:col-span-2">
                <span className="text-slate-500">{t('voucherAmountLabel')}: </span>
                <strong className="font-[var(--font-mono)] text-base">
                  {formatVnd(voucher.amount)} ₫
                </strong>
              </div>
              <div className="sm:col-span-2">
                <span className="text-slate-500">{tCommon('note')}: </span>
                <span>{voucher.note ?? '—'}</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-8 pt-6 text-center text-xs">
            <div>
              <div className="font-bold uppercase">{tCommon('receiverSignature')}</div>
              <div className="mt-14 text-slate-700">{voucher.receiver}</div>
            </div>
            <div>
              <div className="font-bold uppercase">{tCommon('preparerSignature')}</div>
              <div className="mt-14 font-semibold text-slate-800">
                {voucher.createdByName ?? ''}
              </div>
            </div>
          </div>
        </div>
      )}
    </PrintPreviewDialog>
  );
}
