'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import type { CatalogResponse, Invoice, InvoicePrintQuery, Reservation } from '@tpn/contracts';
import {
  Badge,
  Checkbox,
  Select,
  Spinner,
  formatDisplayDate,
  formatDisplayDateTime,
  formatVnd,
} from '@tpn/ui';
import {
  formatApiErrorMessage,
  invoicesApi,
  useInvoice,
  useInvoicePrintHtml,
  useReservation,
} from '@/lib/api';
import { useAppLocale } from '@/i18n/locale-provider';
import {
  buildPrintableInvoiceRows,
  formatVndAsUsdApprox,
} from './finance-helpers';
import { PrintPreviewDialog } from './print-preview-dialog';

type InvoicePrintCurrencyOption = NonNullable<InvoicePrintQuery['currency']>;

export interface InvoicePrintDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  invoiceId: string | null;
  fallbackInvoice?: Invoice | null;
  catalog: CatalogResponse;
  reservation?: Reservation | null;
}

export function InvoicePrintDialog({
  open,
  onOpenChange,
  invoiceId,
  fallbackInvoice = null,
  catalog,
  reservation: providedReservation = null,
}: InvoicePrintDialogProps) {
  const t = useTranslations('finance.print');
  const tCommon = useTranslations('finance.common');
  const tRoot = useTranslations('common');
  const tErrors = useTranslations('apiErrors');
  const { locale } = useAppLocale();

  const invoiceQuery = useInvoice(invoiceId ?? '', {
    enabled: open && Boolean(invoiceId),
  });
  const invoice = invoiceQuery.data ?? fallbackInvoice;

  const reservationQuery = useReservation(invoice?.reservationId ?? '', {
    enabled: open && Boolean(invoice?.reservationId) && !providedReservation,
  });
  const reservation = providedReservation ?? reservationQuery.data ?? null;

  const [flagOverridesById, setFlagOverridesById] = React.useState<{
    invoiceId: string;
    overrides: Partial<Invoice['printFlags']>;
    currency?: InvoicePrintCurrencyOption;
  } | null>(null);

  const flags = React.useMemo<Invoice['printFlags']>(() => {
    const base: Invoice['printFlags'] = invoice?.printFlags ?? {
      combineRooms: false,
      groupByPrice: false,
      hidePrice: false,
      multipleCurrencies: false,
      wholeGroup: false,
    };
    if (invoice && flagOverridesById?.invoiceId === invoice.id) {
      return { ...base, ...flagOverridesById.overrides };
    }
    return base;
  }, [flagOverridesById, invoice]);

  const currencyOption: InvoicePrintCurrencyOption = React.useMemo(() => {
    if (invoice && flagOverridesById?.invoiceId === invoice.id && flagOverridesById.currency) {
      return flagOverridesById.currency;
    }
    return flags.multipleCurrencies ? 'BOTH' : 'VND';
  }, [flagOverridesById, flags.multipleCurrencies, invoice]);

  const combinedOption = flags.combineRooms || flags.wholeGroup;

  const printQueryOptions = React.useMemo(
    () => ({
      hidePrice: flags.hidePrice,
      groupByPrice: flags.groupByPrice,
      currency: currencyOption,
      combined: combinedOption,
    }),
    [combinedOption, currencyOption, flags.groupByPrice, flags.hidePrice],
  );

  const htmlQuery = useInvoicePrintHtml(invoiceId ?? '', printQueryOptions, {
    enabled: open && Boolean(invoiceId),
  });
  const serverHtmlUrl = invoiceId ? invoicesApi.printHtmlUrl(invoiceId, printQueryOptions) : null;

  const usdRate = React.useMemo(() => {
    const usdPay = invoice?.payments.find((p) => p.currencyCode === 'USD' && p.exchangeRate > 1);
    if (usdPay) return usdPay.exchangeRate;
    if (reservation && reservation.currency === 'USD' && reservation.exchangeRate > 1) {
      return reservation.exchangeRate;
    }
    return catalog.currencies.find((c) => c.code === 'USD')?.rateToVnd ?? 25_000;
  }, [catalog.currencies, invoice, reservation]);

  const methodMap = React.useMemo(
    () => new Map(catalog.paymentMethods.map((m) => [m.id, m.name])),
    [catalog.paymentMethods],
  );
  const companyName = React.useMemo(() => {
    if (!invoice?.companyId) return null;
    return catalog.companies.find((c) => c.id === invoice.companyId)?.name ?? null;
  }, [catalog.companies, invoice]);

  const printableRows = React.useMemo(() => {
    if (!invoice) return [];
    return buildPrintableInvoiceRows({
      invoice,
      flags,
      reservation,
      catalog,
      labels: {
        roomPrefix: t('roomPrefix'),
        combinedRoomCharges: t('combinedRoomCharges'),
        groupRoomSummary: t('groupRoomSummary'),
        transferredCharge: t('transferredCharge'),
        nightUnit: t('nightUnit'),
      },
    });
  }, [catalog, flags, invoice, reservation, t]);

  const lineGrossVnd = React.useMemo(
    () =>
      invoice
        ? invoice.lines.reduce((acc, l) => acc + l.amountVnd, 0)
        : 0,
    [invoice],
  );
  const appliedDepositVnd = React.useMemo(
    () =>
      invoice
        ? invoice.deposits.reduce((acc, d) => acc + d.appliedVnd, 0)
        : 0,
    [invoice],
  );

  const toggleFlag = (key: keyof Invoice['printFlags'], checked: boolean) => {
    if (!invoice) return;
    setFlagOverridesById((prev) => {
      const currentOverrides = prev?.invoiceId === invoice.id ? prev.overrides : {};
      const currentCurrency = prev?.invoiceId === invoice.id ? prev.currency : undefined;
      return {
        invoiceId: invoice.id,
        currency: currentCurrency,
        overrides: {
          ...currentOverrides,
          [key]: checked,
        },
      };
    });
  };

  const setCurrencyOption = (nextCurrency: InvoicePrintCurrencyOption) => {
    if (!invoice) return;
    setFlagOverridesById((prev) => {
      const currentOverrides = prev?.invoiceId === invoice.id ? prev.overrides : {};
      return {
        invoiceId: invoice.id,
        currency: nextCurrency,
        overrides: {
          ...currentOverrides,
          multipleCurrencies: nextCurrency !== 'VND',
        },
      };
    });
  };

  return (
    <PrintPreviewDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('invoiceTitle', { code: invoice?.code ?? '—' })}
      description={t('invoicePreviewDesc')}
      serverHtml={htmlQuery.data ?? null}
      serverHtmlUrl={serverHtmlUrl}
      iframeTestId="invoice-print-iframe"
      testId="invoice-print-dialog"
      toolbar={
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
          <span className="font-semibold text-[var(--color-text-secondary)]">
            {t('optionsLabel')}:
          </span>
          <label className="inline-flex max-xl:min-h-[44px] cursor-pointer items-center gap-1.5">
            <Checkbox
              checked={flags.hidePrice}
              onCheckedChange={(v) => toggleFlag('hidePrice', Boolean(v))}
              data-testid="print-flag-hidePrice"
            />
            <span>{t('flagHidePrice')}</span>
          </label>
          <label className="inline-flex max-xl:min-h-[44px] cursor-pointer items-center gap-1.5">
            <Checkbox
              checked={flags.groupByPrice}
              onCheckedChange={(v) => toggleFlag('groupByPrice', Boolean(v))}
              data-testid="print-flag-groupByPrice"
            />
            <span>{t('flagGroupByPrice')}</span>
          </label>
          <div className="inline-flex items-center gap-1.5">
            <span>{t('currencyLabel')}:</span>
            <Select
              aria-label={t('currencyLabel')}
              value={currencyOption}
              onValueChange={(val) =>
                setCurrencyOption((val ?? 'VND') as InvoicePrintCurrencyOption)
              }
              options={[
                { value: 'VND', label: t('currencyVndOnly') },
                { value: 'USD', label: t('currencyUsdOnly') },
                { value: 'BOTH', label: t('currencyBoth') },
              ]}
            />
          </div>
          <label className="inline-flex max-xl:min-h-[44px] cursor-pointer items-center gap-1.5">
            <Checkbox
              checked={flags.combineRooms}
              onCheckedChange={(v) => toggleFlag('combineRooms', Boolean(v))}
              data-testid="print-flag-combineRooms"
            />
            <span>{t('flagCombineRooms')}</span>
          </label>
          <label className="inline-flex max-xl:min-h-[44px] cursor-pointer items-center gap-1.5">
            <Checkbox
              checked={flags.wholeGroup}
              onCheckedChange={(v) => toggleFlag('wholeGroup', Boolean(v))}
              data-testid="print-flag-wholeGroup"
            />
            <span>{t('flagWholeGroup')}</span>
          </label>
        </div>
      }
    >
      {(htmlQuery.isLoading || (invoiceQuery.isLoading && !invoice)) ? (
        <div className="flex min-h-[260px] flex-col items-center justify-center gap-2">
          <Spinner size="md" />
          <span className="text-xs text-slate-500">{tRoot('loading')}</span>
        </div>
      ) : !invoice ? (
        <div className="py-10 text-center text-sm text-slate-500">{t('notFound')}</div>
      ) : (
        <div className="space-y-5 text-[13px] leading-relaxed" data-testid="invoice-print-sheet">
          {htmlQuery.isError ? (
            <div
              role="alert"
              data-print-hidden="true"
              data-testid="invoice-print-error"
              className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900"
            >
              {t('serverFallbackNotice')} ({formatApiErrorMessage(htmlQuery.error, tErrors, { context: 'finance', locale })})
            </div>
          ) : null}
          {/* Hotel Header */}
          <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-slate-800 pb-4">
            <div>
              <h2 className="text-base font-bold uppercase tracking-wide text-slate-900">
                {tCommon('hotelHeaderName')}
              </h2>
              <p className="text-xs text-slate-600">{tCommon('hotelHeaderAddress')}</p>
              <p className="text-xs text-slate-600">{tCommon('hotelHeaderPhone')}</p>
              <p className="text-xs text-slate-600">{tCommon('hotelHeaderTax')}</p>
            </div>
            <div className="text-right">
              <div className="text-lg font-bold uppercase tracking-wide text-slate-900">
                {invoice.receiptType === 'VAT' ? t('invoiceHeadingVat') : t('invoiceHeadingNormal')}
              </div>
              <div className="font-[var(--font-mono)] text-sm font-bold text-slate-900">
                {t('invoiceNo')}: {invoice.code}
              </div>
              <div className="text-xs text-slate-600">
                {t('paidAtLabel')}: {formatDisplayDateTime(invoice.paidAt)}
              </div>
              {invoice.status === 'CANCELLED' ? (
                <Badge variant="danger" className="mt-1">
                  {t('cancelledStamp')}
                </Badge>
              ) : null}
            </div>
          </div>

          {invoice.status === 'CANCELLED' ? (
            <div className="rounded border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800">
              <strong>{t('cancelledNotice')}:</strong> {invoice.cancelReason ?? '—'} ·{' '}
              {invoice.cancelledByName ?? invoice.cancelledBy ?? '—'} (
              {invoice.cancelledAt ? formatDisplayDateTime(invoice.cancelledAt) : '—'})
            </div>
          ) : null}

          {/* Guest & Reservation Info */}
          <div className="grid grid-cols-1 gap-2 rounded border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-2">
            <div className="space-y-1">
              <div>
                <span className="text-slate-500">{t('customerLabel')}: </span>
                <strong>{invoice.customerName ?? reservation?.bookerName ?? '—'}</strong>
              </div>
              {companyName ? (
                <div>
                  <span className="text-slate-500">{t('companyLabel')}: </span>
                  <strong>{companyName}</strong>
                </div>
              ) : null}
              {invoice.taxCode ? (
                <div>
                  <span className="text-slate-500">{t('taxCodeLabel')}: </span>
                  <span className="font-[var(--font-mono)]">{invoice.taxCode}</span>
                </div>
              ) : null}
              {invoice.address ? (
                <div>
                  <span className="text-slate-500">{t('addressLabel')}: </span>
                  <span>{invoice.address}</span>
                </div>
              ) : null}
            </div>
            <div className="space-y-1 sm:text-right">
              <div>
                <span className="text-slate-500">{t('reservationCodeLabel')}: </span>
                <strong className="font-[var(--font-mono)]">
                  {reservation?.code ?? invoice.reservationId.slice(0, 8)}
                </strong>
              </div>
              {reservation?.groupName ? (
                <div>
                  <span className="text-slate-500">{t('groupNameLabel')}: </span>
                  <strong>{reservation.groupName}</strong>
                </div>
              ) : null}
              {reservation?.rooms[0] ? (
                <div>
                  <span className="text-slate-500">{t('stayRangeLabel')}: </span>
                  <span className="font-[var(--font-mono)]">
                    {formatDisplayDate(reservation.rooms[0].arrivalAt)} –{' '}
                    {formatDisplayDate(reservation.rooms[0].departureAt)}
                  </span>
                </div>
              ) : null}
              <div>
                <span className="text-slate-500">{tCommon('cashier')}: </span>
                <span>{invoice.cashierName ?? invoice.createdByName ?? '—'}</span>
              </div>
            </div>
          </div>

          {/* Line Items Table */}
          <table className="w-full border-collapse border border-slate-300 text-xs">
            <thead>
              <tr className="bg-slate-100 text-slate-800">
                <th className="border border-slate-300 px-2.5 py-2 text-center w-10">#</th>
                <th className="border border-slate-300 px-2.5 py-2 text-left">
                  {t('colDescription')}
                </th>
                <th className="border border-slate-300 px-2.5 py-2 text-center w-16">
                  {t('colQty')}
                </th>
                {!flags.hidePrice ? (
                  <th className="border border-slate-300 px-2.5 py-2 text-right">
                    {t('colUnitPrice')}
                  </th>
                ) : null}
                <th className="border border-slate-300 px-2.5 py-2 text-right">
                  {t('colAmountVnd')}
                </th>
                {flags.multipleCurrencies ? (
                  <th className="border border-slate-300 px-2.5 py-2 text-right">
                    {t('colAmountUsd')}
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {printableRows.map((row, idx) => (
                <tr key={row.key}>
                  <td className="border border-slate-300 px-2.5 py-1.5 text-center font-[var(--font-mono)]">
                    {idx + 1}
                  </td>
                  <td className="border border-slate-300 px-2.5 py-1.5">{row.description}</td>
                  <td className="border border-slate-300 px-2.5 py-1.5 text-center font-[var(--font-mono)]">
                    {row.quantity}
                  </td>
                  {!flags.hidePrice ? (
                    <td className="border border-slate-300 px-2.5 py-1.5 text-right font-[var(--font-mono)] tabular-nums">
                      {row.unitPriceVnd !== null ? `${formatVnd(row.unitPriceVnd)} ₫` : '—'}
                    </td>
                  ) : null}
                  <td className="border border-slate-300 px-2.5 py-1.5 text-right font-[var(--font-mono)] tabular-nums">
                    {flags.hidePrice && !row.isTransfer && flags.combineRooms
                      ? `${formatVnd(row.amountVnd)} ₫`
                      : flags.hidePrice
                        ? t('priceHiddenCell')
                        : `${formatVnd(row.amountVnd)} ₫`}
                  </td>
                  {flags.multipleCurrencies ? (
                    <td className="border border-slate-300 px-2.5 py-1.5 text-right font-[var(--font-mono)] tabular-nums">
                      {flags.hidePrice ? t('priceHiddenCell') : formatVndAsUsdApprox(row.amountVnd, usdRate)}
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>

          {/* Totals & Payment Breakdown */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 text-xs">
              <div className="font-semibold text-slate-800">{t('paymentMethodsTitle')}</div>
              {invoice.payments.length === 0 ? (
                <p className="text-slate-500">{t('noDirectPayment')}</p>
              ) : (
                <ul className="space-y-1">
                  {invoice.payments.map((p) => (
                    <li key={p.id} className="flex items-center justify-between border-b border-dotted border-slate-200 pb-0.5">
                      <span>
                        {methodMap.get(p.paymentMethodId) ?? '—'} (
                        {p.currencyCode === 'USD'
                          ? `$${p.amountUsd} × ${formatVnd(p.exchangeRate)}`
                          : 'VND'}
                        )
                      </span>
                      <span className="font-[var(--font-mono)] font-semibold tabular-nums">
                        {formatVnd(p.amountVnd)} ₫
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="space-y-1.5 rounded border border-slate-300 p-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-600">{t('grossChargesLabel')}:</span>
                <span className="font-[var(--font-mono)] tabular-nums">
                  {formatVnd(lineGrossVnd)} ₫
                </span>
              </div>
              {appliedDepositVnd > 0 ? (
                <div className="flex items-center justify-between">
                  <span className="text-slate-600">{t('appliedDepositLabel')}:</span>
                  <span className="font-[var(--font-mono)] tabular-nums">
                    -{formatVnd(appliedDepositVnd)} ₫
                  </span>
                </div>
              ) : null}
              <div className="flex items-center justify-between border-t border-slate-300 pt-1.5 text-sm font-bold">
                <span>{t('invoiceTotalLabel')}:</span>
                <span className="font-[var(--font-mono)] tabular-nums">
                  {formatVnd(invoice.totalVnd)} ₫
                  {flags.multipleCurrencies ? (
                    <span className="ml-1.5 text-xs font-normal text-slate-600">
                      ({formatVndAsUsdApprox(invoice.totalVnd, usdRate)})
                    </span>
                  ) : null}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600">{t('paidTotalLabel')}:</span>
                <span className="font-[var(--font-mono)] font-semibold tabular-nums">
                  {formatVnd(invoice.paidVnd)} ₫
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600">
                  {invoice.remainingVnd < 0 ? t('refundDueLabel') : t('remainingLabel')}:
                </span>
                <span className="font-[var(--font-mono)] font-bold tabular-nums">
                  {formatVnd(invoice.remainingVnd)} ₫
                </span>
              </div>
            </div>
          </div>

          {/* Signatures */}
          <div className="grid grid-cols-2 gap-8 pt-6 text-center text-xs">
            <div>
              <div className="font-bold uppercase">{tCommon('customerSignature')}</div>
              <div className="mt-14 text-slate-500">
                {invoice.customerName ?? reservation?.bookerName ?? ''}
              </div>
            </div>
            <div>
              <div className="font-bold uppercase">{tCommon('cashierSignature')}</div>
              <div className="mt-14 font-semibold text-slate-800">
                {invoice.cashierName ?? invoice.createdByName ?? ''}
              </div>
            </div>
          </div>
        </div>
      )}
    </PrintPreviewDialog>
  );
}
