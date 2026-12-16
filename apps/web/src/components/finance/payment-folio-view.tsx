'use client';

import * as React from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type {
  CatalogResponse,
  CurrencyCode,
  Deposit,
  Folio,
  Invoice,
  PaymentTransfer,
  Reservation,
} from '@tpn/contracts';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
  FormField,
  Input,
  MoneyInput,
  PageHeader,
  Select,
  Spinner,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  cn,
  formatDisplayDate,
  formatDisplayDateTime,
  formatVnd,
  toast,
} from '@tpn/ui';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRightLeft,
  Ban,
  Banknote,
  CheckCircle2,
  Coins,
  FileText,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { useAppLocale } from '@/i18n/locale-provider';
import {
  isApiClientError,
  useCancelDeposit,
  useCancelInvoice,
  useCancelPaymentTransfer,
  useCatalog,
  useCreateInvoice,
  useFolio,
  useInvoices,
  useReservation,
  formatApiErrorMessage,
} from '@/lib/api';
import { getRoomStatusBadgeVariant } from '@/components/reservations/reservation-detail-helpers';
import { features } from '@/lib/features';
import { CollectDepositDialog, RefundDepositDialog } from './deposit-dialogs';
import { DepositPrintDialog } from './deposit-print-sheet';
import { FinanceCancelDialog } from './finance-cancel-dialog';
import {
  computePriorInvoiceBalanceOffsetVnd,
  computeRoomNightEffectiveAmounts,
  convertUsdToVndBigInt,
  getDepositStatusBadgeVariant,
  getInvoiceStatusBadgeVariant,
  getTransferStatusBadgeVariant,
  isDepositApplicableToSelection,
  isValidUsdInput,
  normalizeUsd2,
  usdCentsBigInt,
} from './finance-helpers';
import { InvoicePrintDialog } from './invoice-print-sheet';
import { PaymentTransferDialog } from './payment-transfer-dialog';

type FolioTabKey = 'charges' | 'deposits' | 'invoices';

interface PaymentDraftRow {
  key: string;
  paymentMethodId: string;
  currencyCode: CurrencyCode;
  amountVnd: number | null;
  amountUsd: string;
  exchangeRate: number | null;
}

export interface PaymentFolioViewProps {
  reservationId: string;
  initialTab?: string | null;
}

function parseFolioTab(raw?: string | null): FolioTabKey {
  if (raw === 'deposits' || raw === 'invoices' || raw === 'charges') {
    return raw;
  }
  return 'charges';
}

export function PaymentFolioView({
  reservationId,
  initialTab,
}: PaymentFolioViewProps) {
  const t = useTranslations('finance.folio');
  const tRoot = useTranslations('common');

  const catalogQuery = useCatalog();
  const reservationQuery = useReservation(reservationId);
  const folioQuery = useFolio(reservationId);
  const invoicesQuery = useInvoices({
    reservationId,
    page: 1,
    pageSize: 100,
  });

  const catalog = catalogQuery.data;
  const reservation = reservationQuery.data;
  const folio = folioQuery.data;
  const invoicesList = React.useMemo(
    () => invoicesQuery.data?.items ?? [],
    [invoicesQuery.data?.items],
  );

  if (catalogQuery.isLoading || reservationQuery.isLoading || folioQuery.isLoading) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3">
        <Spinner size="md" />
        <span className="text-sm text-[var(--color-text-muted)]">{tRoot('loading')}</span>
      </div>
    );
  }

  if (
    catalogQuery.isError ||
    reservationQuery.isError ||
    folioQuery.isError ||
    !catalog ||
    !reservation ||
    !folio
  ) {
    return (
      <div className="mx-auto max-w-2xl p-6">
        <Card>
          <CardContent className="space-y-3 py-8 text-center">
            <AlertCircle className="mx-auto h-8 w-8 text-[var(--color-danger-600)]" />
            <div className="font-semibold">{t('loadErrorTitle')}</div>
            <div className="text-xs text-[var(--color-text-muted)]">
              {isApiClientError(folioQuery.error)
                ? folioQuery.error.message
                : isApiClientError(reservationQuery.error)
                  ? reservationQuery.error.message
                  : t('loadErrorDesc')}
            </div>
            <div className="flex justify-center gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  void reservationQuery.refetch();
                  void folioQuery.refetch();
                }}
                leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              >
                {tRoot('retry')}
              </Button>
              <Button asChild variant="primary">
                <Link href="/frontdesk">{tRoot('backToFrontdesk')}</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <PaymentFolioWorkspace
      key={reservation.id}
      reservation={reservation}
      catalog={catalog}
      folio={folio}
      invoicesList={invoicesList}
      initialTab={initialTab}
      onRefetchFolio={() => {
        void folioQuery.refetch();
      }}
    />
  );
}

interface PaymentFolioWorkspaceProps {
  reservation: Reservation;
  catalog: CatalogResponse;
  folio: Folio;
  invoicesList: readonly Invoice[];
  initialTab?: string | null;
  onRefetchFolio: () => void;
}

function PaymentFolioWorkspace({
  reservation,
  catalog,
  folio,
  invoicesList,
  initialTab,
  onRefetchFolio,
}: PaymentFolioWorkspaceProps) {
  const t = useTranslations('finance.folio');
  const tCommon = useTranslations('finance.common');
  const tDep = useTranslations('finance.deposits');
  const tInv = useTranslations('finance.invoices');
  const tTr = useTranslations('finance.transfer');
  const tPrint = useTranslations('finance.print');
  const tDetail = useTranslations('reservations.detail');
  const tRoot = useTranslations('common');
  const tErrors = useTranslations('apiErrors');
  const { locale } = useAppLocale();
  const reservationId = reservation.id;
  const showInvoices = features.invoices;

  const createInvoice = useCreateInvoice();
  const cancelInvoice = useCancelInvoice();
  const cancelDeposit = useCancelDeposit();
  const cancelTransfer = useCancelPaymentTransfer();

  const initialGuest =
    reservation.rooms
      .flatMap((r) => r.guests)
      .find((g) => g.isRepresentative)?.guest.fullName ??
    reservation.rooms.flatMap((r) => r.guests)[0]?.guest.fullName ??
    reservation.bookerName ??
    '';
  const initialCompany = reservation.companyId
    ? catalog.companies.find((c) => c.id === reservation.companyId)
    : undefined;
  const defaultUsdRate =
    catalog.currencies.find((c) => c.code === 'USD')?.rateToVnd ?? 25_000;
  const initialPaymentRate =
    reservation.currency === 'USD' && reservation.exchangeRate > 1
      ? reservation.exchangeRate
      : defaultUsdRate;

  const [activeTab, setActiveTab] = React.useState<FolioTabKey>(() =>
    parseFolioTab(initialTab),
  );
  const [wholeGroup, setWholeGroup] = React.useState<boolean>(false);
  const [selectedNightIds, setSelectedNightIds] = React.useState<Set<string>>(() => new Set());
  const [selectedTransferIds, setSelectedTransferIds] = React.useState<Set<string>>(() => new Set());
  const [appliedDeposits, setAppliedDeposits] = React.useState<Record<string, number>>({});

  // Billing header fields
  const [receiptType, setReceiptType] = React.useState<'NORMAL' | 'VAT'>('NORMAL');
  const [customerName, setCustomerName] = React.useState<string>(
    () => initialGuest || initialCompany?.name || '',
  );
  const [companyId, setCompanyId] = React.useState<string>(() => reservation.companyId ?? '');
  const [taxCode, setTaxCode] = React.useState<string>(() => initialCompany?.taxCode ?? '');
  const [address, setAddress] = React.useState<string>(() => initialCompany?.address ?? '');

  // Print flags for invoice creation
  const [printFlags, setPrintFlags] = React.useState<Invoice['printFlags']>(() => ({
    combineRooms: false,
    groupByPrice: false,
    hidePrice: reservation.hidePriceOnInvoice,
    multipleCurrencies: false,
    wholeGroup: reservation.kind === 'GROUP',
  }));

  // Split payment rows
  const [paymentRows, setPaymentRows] = React.useState<PaymentDraftRow[]>(() => [
    {
      key: 'pay-1',
      paymentMethodId:
        reservation.paymentMethodId || catalog.paymentMethods[0]?.id || '',
      currencyCode: reservation.currency,
      amountVnd: null,
      amountUsd: '0.00',
      exchangeRate: initialPaymentRate,
    },
  ]);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [lastCreatedInvoice, setLastCreatedInvoice] = React.useState<Invoice | null>(null);

  // Dialog states
  const [collectDepositOpen, setCollectDepositOpen] = React.useState(false);
  const [refundTarget, setRefundTarget] = React.useState<Deposit | null>(null);
  const [cancelDepositTarget, setCancelDepositTarget] = React.useState<Deposit | null>(null);
  const [cancelDepositError, setCancelDepositError] = React.useState<string | null>(null);
  const [printDepositTarget, setPrintDepositTarget] = React.useState<Deposit | null>(null);

  const [transferDialogOpen, setTransferDialogOpen] = React.useState(false);
  const [transferInitialRoomId, setTransferInitialRoomId] = React.useState<string | undefined>(
    undefined,
  );
  const [cancelTransferTarget, setCancelTransferTarget] = React.useState<PaymentTransfer | null>(
    null,
  );
  const [cancelTransferError, setCancelTransferError] = React.useState<string | null>(null);

  const [cancelInvoiceTarget, setCancelInvoiceTarget] = React.useState<Invoice | null>(null);
  const [cancelInvoiceError, setCancelInvoiceError] = React.useState<string | null>(null);
  const [printInvoiceTarget, setPrintInvoiceTarget] = React.useState<Invoice | null>(null);

  const paidInvoices = React.useMemo(
    () => invoicesList.filter((inv) => inv.status === 'PAID'),
    [invoicesList],
  );

  // Compute effective night amounts (with BigInt transfer offset) per room
  const effectiveNightResult = React.useMemo(() => {
    const map = new Map<string, { effectiveAmountVnd: number; transferDeductionVnd: number }>();
    if (!folio) return { map, error: null as string | null };
    try {
      for (const room of folio.rooms) {
        const roomLines = folio.lines.filter((l) => l.reservationRoomId === room.reservationRoomId);
        const roomEff = computeRoomNightEffectiveAmounts(room, roomLines, paidInvoices);
        for (const [nid, val] of roomEff.entries()) {
          map.set(nid, val);
        }
      }
      return { map, error: null as string | null };
    } catch (err) {
      return {
        map: new Map<string, { effectiveAmountVnd: number; transferDeductionVnd: number }>(),
        error: formatApiErrorMessage(err, tErrors, { context: 'finance', locale }),
      };
    }
  }, [folio, locale, paidInvoices, tErrors]);
  const effectiveNightMap = effectiveNightResult.map;
  const effectiveNightError = effectiveNightResult.error;

  const activeRoomIds = React.useMemo(() => {
    const set = new Set<string>();
    if (!reservation) return set;
    for (const rm of reservation.rooms) {
      if (rm.status !== 'CANCELLED' && rm.status !== 'NO_SHOW') {
        set.add(rm.id);
      }
    }
    return set;
  }, [reservation]);

  const unbilledNights = React.useMemo(
    () => (folio ? folio.lines.filter((l) => !l.invoiced) : []),
    [folio],
  );

  const paidTransferIdSet = React.useMemo(() => {
    const set = new Set<string>();
    for (const inv of paidInvoices) {
      for (const l of inv.lines) {
        if (l.paymentTransferId) set.add(l.paymentTransferId);
      }
    }
    return set;
  }, [paidInvoices]);

  const incomingTransfers = React.useMemo(
    () =>
      (folio?.transfers ?? []).filter(
        (t) => t.toReservationId === reservationId,
      ),
    [folio?.transfers, reservationId],
  );

  const outgoingTransfers = React.useMemo(
    () =>
      (folio?.transfers ?? []).filter(
        (t) => t.toReservationId !== reservationId,
      ),
    [folio?.transfers, reservationId],
  );

  const unbilledIncomingTransfers = React.useMemo(
    () =>
      incomingTransfers.filter(
        (t) => t.status === 'ACTIVE' && !paidTransferIdSet.has(t.id),
      ),
    [incomingTransfers, paidTransferIdSet],
  );

  const effectiveSelectedNightIds = React.useMemo(() => {
    if (wholeGroup) {
      return new Set(unbilledNights.map((l) => l.roomNightId));
    }
    return new Set(
      unbilledNights
        .filter((l) => selectedNightIds.has(l.roomNightId))
        .map((l) => l.roomNightId),
    );
  }, [selectedNightIds, unbilledNights, wholeGroup]);

  const effectiveSelectedTransferIds = React.useMemo(() => {
    if (wholeGroup) {
      return new Set(unbilledIncomingTransfers.map((t) => t.id));
    }
    return new Set(
      unbilledIncomingTransfers
        .filter((t) => selectedTransferIds.has(t.id))
        .map((t) => t.id),
    );
  }, [selectedTransferIds, unbilledIncomingTransfers, wholeGroup]);

  const selectedRoomIds = React.useMemo(() => {
    const set = new Set<string>();
    for (const line of unbilledNights) {
      if (effectiveSelectedNightIds.has(line.roomNightId)) {
        set.add(line.reservationRoomId);
      }
    }
    return set;
  }, [effectiveSelectedNightIds, unbilledNights]);

  const selectedLinesTotalVnd = React.useMemo(() => {
    let total = BigInt(0);
    for (const line of unbilledNights) {
      if (effectiveSelectedNightIds.has(line.roomNightId)) {
        const eff = effectiveNightMap.get(line.roomNightId)?.effectiveAmountVnd ?? line.amountVnd;
        total += BigInt(eff);
      }
    }
    for (const t of unbilledIncomingTransfers) {
      if (effectiveSelectedTransferIds.has(t.id)) {
        total += BigInt(t.amountVnd);
      }
    }
    return Number(total);
  }, [
    effectiveNightMap,
    effectiveSelectedNightIds,
    effectiveSelectedTransferIds,
    unbilledIncomingTransfers,
    unbilledNights,
  ]);

  const validAppliedDeposits = React.useMemo(() => {
    if (!folio) return [];
    const list: Array<{ depositId: string; appliedVnd: number }> = [];
    for (const dep of folio.deposits) {
      const requested = appliedDeposits[dep.id] ?? 0;
      if (requested <= 0) continue;
      if (!isDepositApplicableToSelection(dep, selectedRoomIds, wholeGroup, activeRoomIds)) {
        continue;
      }
      const capped = Math.min(requested, dep.availableVnd);
      if (capped > 0) {
        list.push({ depositId: dep.id, appliedVnd: capped });
      }
    }
    return list;
  }, [activeRoomIds, appliedDeposits, folio, selectedRoomIds, wholeGroup]);

  const appliedDepositsTotalVnd = React.useMemo(
    () => validAppliedDeposits.reduce((acc, d) => acc + d.appliedVnd, 0),
    [validAppliedDeposits],
  );

  const rawInvoiceTotalVnd = selectedLinesTotalVnd - appliedDepositsTotalVnd;
  const invoiceTotalVnd = Math.max(0, rawInvoiceTotalVnd);
  const depositExceedsSelected = rawInvoiceTotalVnd < 0;

  const priorBalanceOffsetVnd = React.useMemo(
    () =>
      computePriorInvoiceBalanceOffsetVnd({
        folio,
        effectiveNightMap,
        paidInvoices,
        hasTransferOffsetError: Boolean(effectiveNightError),
      }),
    [effectiveNightError, effectiveNightMap, folio, paidInvoices],
  );

  const paymentRowVnd = (row: PaymentDraftRow): number => {
    if (row.currencyCode === 'VND') {
      return Math.max(0, Math.trunc(row.amountVnd ?? 0));
    }
    if (!isValidUsdInput(row.amountUsd)) return 0;
    return Number(convertUsdToVndBigInt(row.amountUsd, row.exchangeRate ?? 0));
  };

  const paymentsTotalVnd = React.useMemo(
    () => paymentRows.reduce((acc, row) => acc + paymentRowVnd(row), 0),
    [paymentRows],
  );

  const hasSelection =
    effectiveSelectedNightIds.size > 0 || effectiveSelectedTransferIds.size > 0;
  const availableCreditVnd = priorBalanceOffsetVnd < 0 ? -priorBalanceOffsetVnd : 0;
  const appliedCreditVnd = hasSelection
    ? Math.min(availableCreditVnd, Math.max(0, invoiceTotalVnd - paymentsTotalVnd))
    : 0;
  const effectiveInvoiceDueVnd = hasSelection
    ? Math.max(0, invoiceTotalVnd + priorBalanceOffsetVnd)
    : 0;
  const invoiceRemainingDelta = effectiveInvoiceDueVnd - paymentsTotalVnd;

  const toggleWholeGroup = (checked: boolean) => {
    setSubmitError(null);
    if (checked) {
      setWholeGroup(true);
      setSelectedNightIds(new Set(unbilledNights.map((l) => l.roomNightId)));
      setSelectedTransferIds(new Set(unbilledIncomingTransfers.map((t) => t.id)));
      setPrintFlags((p) => ({ ...p, wholeGroup: true }));
    } else {
      setWholeGroup(false);
      setSelectedNightIds(new Set());
      setSelectedTransferIds(new Set());
      setPrintFlags((p) => ({ ...p, wholeGroup: false }));
    }
  };

  const toggleRoomNights = (roomId: string, checked: boolean) => {
    setSubmitError(null);
    const roomUnbilledIds = unbilledNights
      .filter((l) => l.reservationRoomId === roomId)
      .map((l) => l.roomNightId);
    const baseNights = new Set(effectiveSelectedNightIds);
    const baseTransfers = new Set(effectiveSelectedTransferIds);
    setWholeGroup(false);

    if (checked) {
      for (const nid of roomUnbilledIds) baseNights.add(nid);
    } else {
      for (const nid of roomUnbilledIds) baseNights.delete(nid);
    }
    setSelectedNightIds(baseNights);
    setSelectedTransferIds(baseTransfers);
  };

  const toggleSingleNight = (nightId: string, checked: boolean) => {
    setSubmitError(null);
    const baseNights = new Set(effectiveSelectedNightIds);
    const baseTransfers = new Set(effectiveSelectedTransferIds);
    setWholeGroup(false);
    if (checked) {
      baseNights.add(nightId);
    } else {
      baseNights.delete(nightId);
    }
    setSelectedNightIds(baseNights);
    setSelectedTransferIds(baseTransfers);
  };

  const toggleIncomingTransfer = (transferId: string, checked: boolean) => {
    setSubmitError(null);
    const baseNights = new Set(effectiveSelectedNightIds);
    const baseTransfers = new Set(effectiveSelectedTransferIds);
    setWholeGroup(false);
    if (checked) {
      baseTransfers.add(transferId);
    } else {
      baseTransfers.delete(transferId);
    }
    setSelectedNightIds(baseNights);
    setSelectedTransferIds(baseTransfers);
  };

  const handleAddPaymentRow = () => {
    if (!catalog) return;
    const remainingToCover = Math.max(0, effectiveInvoiceDueVnd - paymentsTotalVnd);
    setPaymentRows((prev) => [
      ...prev,
      {
        key: `pay-${Date.now()}-${prev.length + 1}`,
        paymentMethodId: catalog.paymentMethods[0]?.id ?? '',
        currencyCode: 'VND',
        amountVnd: remainingToCover > 0 ? remainingToCover : null,
        amountUsd: '0.00',
        exchangeRate: defaultUsdRate,
      },
    ]);
  };

  const handleFillExactOnRow = (rowKey: string) => {
    const othersSum = paymentRows
      .filter((r) => r.key !== rowKey)
      .reduce((acc, r) => acc + paymentRowVnd(r), 0);
    const needed = Math.max(0, effectiveInvoiceDueVnd - othersSum);
    setPaymentRows((prev) =>
      prev.map((row) =>
        row.key !== rowKey
          ? row
          : row.currencyCode === 'VND'
            ? { ...row, amountVnd: needed }
            : row,
      ),
    );
  };

  const handleSubmitInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!folio || !reservation) return;

    if (!hasSelection) {
      setSubmitError(t('errorSelectNightOrTransfer'));
      return;
    }
    if (depositExceedsSelected) {
      setSubmitError(t('errorDepositExceedsTotal'));
      return;
    }

    const activePayments: Array<{
      currencyCode: CurrencyCode;
      amount: number;
      amountUsd: string;
      exchangeRate: number;
      paymentMethodId: string;
    }> = [];

    for (const row of paymentRows) {
      if (row.currencyCode === 'VND') {
        const amt = Math.trunc(row.amountVnd ?? 0);
        if (amt > 0) {
          activePayments.push({
            currencyCode: 'VND',
            amount: amt,
            amountUsd: '0.00',
            exchangeRate: 1,
            paymentMethodId: row.paymentMethodId,
          });
        }
      } else {
        const trimmedUsd = row.amountUsd.trim();
        if (trimmedUsd && trimmedUsd !== '0' && trimmedUsd !== '0.00') {
          if (!isValidUsdInput(trimmedUsd) || usdCentsBigInt(trimmedUsd) <= BigInt(0)) {
            setSubmitError(t('errorInvalidUsdPayment'));
            return;
          }
          if (!row.exchangeRate || row.exchangeRate <= 0) {
            setSubmitError(t('errorInvalidExchangeRate'));
            return;
          }
          activePayments.push({
            currencyCode: 'USD',
            amount: 0,
            amountUsd: normalizeUsd2(trimmedUsd),
            exchangeRate: Math.trunc(row.exchangeRate),
            paymentMethodId: row.paymentMethodId,
          });
        }
      }
    }

    const groupedLines: Array<{ reservationRoomId: string; roomNightIds: string[] }> = [];
    if (!wholeGroup) {
      const byRoom = new Map<string, string[]>();
      for (const l of unbilledNights) {
        if (!effectiveSelectedNightIds.has(l.roomNightId)) continue;
        const arr = byRoom.get(l.reservationRoomId) ?? [];
        arr.push(l.roomNightId);
        byRoom.set(l.reservationRoomId, arr);
      }
      for (const [rid, ids] of byRoom.entries()) {
        groupedLines.push({ reservationRoomId: rid, roomNightIds: ids });
      }
    }

    setSubmitError(null);
    try {
      const created = await createInvoice.mutateAsync({
        reservationId,
        wholeGroup,
        lines: wholeGroup ? [] : groupedLines,
        transferIds: wholeGroup ? [] : Array.from(effectiveSelectedTransferIds),
        payments: activePayments,
        deposits: validAppliedDeposits,
        totalVnd: invoiceTotalVnd,
        receiptType: showInvoices ? receiptType : 'NORMAL',
        customerName: customerName.trim() || undefined,
        companyId: companyId || undefined,
        taxCode: showInvoices ? taxCode.trim() || undefined : undefined,
        address: showInvoices ? address.trim() || undefined : undefined,
        printFlags,
      });

      setLastCreatedInvoice(created);
      setWholeGroup(false);
      setSelectedNightIds(new Set());
      setSelectedTransferIds(new Set());
      setAppliedDeposits({});
      setPaymentRows((prev) =>
        prev.slice(0, 1).map((r) => ({ ...r, amountVnd: null, amountUsd: '0.00' })),
      );

      toast({
        title: showInvoices
          ? t('createInvoiceSuccess', { code: created.code })
          : t('createPaymentSuccess', { code: created.code }),
        variant: 'success',
      });
    } catch (err) {
      const msg = formatApiErrorMessage(err, tErrors, { context: 'invoice', locale });
      setSubmitError(msg);
      toast({ title: msg, variant: 'danger' });
      if (isApiClientError(err) && err.status === 409) {
        setWholeGroup(false);
        setSelectedNightIds(new Set());
        setSelectedTransferIds(new Set());
        onRefetchFolio();
      }
    }
  };

  const methodMap = new Map(catalog.paymentMethods.map((m) => [m.id, m.name]));
  const companyMap = new Map(catalog.companies.map((c) => [c.id, c]));

  return (
    <div className="flex flex-col">
      <PageHeader
        title={t('pageTitle', { code: reservation.code })}
        description={
          reservation.groupName
            ? `${reservation.groupName} · ${showInvoices ? t('pageDescription') : t('pageDescriptionPaymentOnly')}`
            : showInvoices
              ? t('pageDescription')
              : t('pageDescriptionPaymentOnly')
        }
        breadcrumbs={[
          { label: tRoot('home'), href: '/frontdesk' },
          { label: reservation.code, href: `/reservations/${reservation.id}` },
          { label: t('breadcrumbLabel') },
        ]}
        badge={
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="brand">
              {reservation.kind === 'GROUP' ? tDetail('badgeGroup') : tDetail('badgeIndividual')}
            </Badge>
            <Badge
              variant={
                folio.remainingVnd > 0
                  ? 'danger'
                  : folio.remainingVnd < 0
                    ? 'warning'
                    : 'success'
              }
              data-testid="folio-header-remaining-badge"
            >
              {folio.remainingVnd < 0
                ? t('headerRefundBadge', { amount: formatVnd(folio.remainingVnd) })
                : t('headerRemainingBadge', { amount: formatVnd(folio.remainingVnd) })}
            </Badge>
          </div>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setCollectDepositOpen(true)}
              leftIcon={<Coins className="h-3.5 w-3.5" aria-hidden="true" />}
              data-testid="folio-collect-deposit-btn"
            >
              {tDep('collectBtn')}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setTransferInitialRoomId(undefined);
                setTransferDialogOpen(true);
              }}
              leftIcon={<ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />}
              data-testid="folio-open-transfer-btn"
            >
              {tTr('openBtn')}
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link href={`/reservations/${reservation.id}`}>
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('openReservationBtn')}</span>
              </Link>
            </Button>
            <Button asChild size="sm" variant="ghost">
              <Link href="/check-out">
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('goToCheckoutBtn')}</span>
              </Link>
            </Button>
          </div>
        }
      />

      <div className="mx-auto w-full max-w-[1600px] space-y-4 px-4 py-4 sm:px-6">
        {folio.remainingVnd < 0 ? (
          <div
            role="alert"
            data-testid="folio-overpayment-warning"
            className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--color-warning-200)] bg-[var(--color-warning-50)] px-4 py-3 text-sm text-[var(--color-warning-700)]"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div>
                <div className="font-semibold">
                  {t('overpaymentWarningText', {
                    amount: `${formatVnd(Math.abs(folio.remainingVnd))} ₫`,
                  })}
                </div>
                <div className="mt-0.5 text-xs">{t('overpaymentWarningHint')}</div>
              </div>
            </div>
            <Button asChild size="xs" variant="outline">
              <Link href="/vouchers">
                <span>{t('openVouchersBtn')}</span>
              </Link>
            </Button>
          </div>
        ) : null}

        {lastCreatedInvoice ? (
          <div
            role="status"
            data-testid="invoice-created-banner"
            className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--color-success-200)] bg-[var(--color-success-50)] px-4 py-2.5 text-sm text-[var(--color-success-700)]"
          >
            <div className="flex items-center gap-2 font-semibold">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                {showInvoices
                  ? t('createdBannerText', {
                      code: lastCreatedInvoice.code,
                      total: formatVnd(lastCreatedInvoice.totalVnd),
                      paid: formatVnd(lastCreatedInvoice.paidVnd),
                    })
                  : t('createdPaymentBannerText', {
                      code: lastCreatedInvoice.code,
                      total: formatVnd(lastCreatedInvoice.totalVnd),
                      paid: formatVnd(lastCreatedInvoice.paidVnd),
                    })}
              </span>
            </div>
            {showInvoices ? (
              <Button
                type="button"
                size="xs"
                variant="primary"
                onClick={() => setPrintInvoiceTarget(lastCreatedInvoice)}
                leftIcon={<Printer className="h-3.5 w-3.5" aria-hidden="true" />}
                data-testid="print-last-invoice-btn"
              >
                {t('printInvoiceBtn')}
              </Button>
            ) : null}
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_390px]">
          {/* Left column: Billing Header + Tabs */}
          <div className="space-y-4">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-[var(--text-md)]">
                  {showInvoices ? t('billingHeaderTitle') : t('payerHeaderTitle')}
                </CardTitle>
                <CardDescription>
                  {showInvoices ? t('billingHeaderDesc') : t('payerHeaderDesc')}
                </CardDescription>
              </CardHeader>
              <CardContent
                className={cn(
                  'grid grid-cols-1 gap-3 sm:grid-cols-2',
                  showInvoices && 'lg:grid-cols-3',
                )}
              >
                {showInvoices ? (
                  <FormField label={t('receiptTypeLabel')} htmlFor="inv-receipt-type">
                    <Select
                      id="inv-receipt-type"
                      value={receiptType}
                      onValueChange={(v) => setReceiptType((v as 'NORMAL' | 'VAT') ?? 'NORMAL')}
                      options={[
                        { value: 'NORMAL', label: t('receiptNormal') },
                        { value: 'VAT', label: t('receiptVat') },
                      ]}
                    />
                  </FormField>
                ) : null}

                <FormField label={t('customerNameLabel')} htmlFor="inv-customer-name">
                  <Input
                    id="inv-customer-name"
                    data-testid="invoice-customer-name"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder={t('customerNamePlaceholder')}
                  />
                </FormField>

                <FormField label={t('companyLabel')} htmlFor="inv-company">
                  <Select
                    id="inv-company"
                    value={companyId || '__NONE__'}
                    onValueChange={(val) => {
                      const nextId = !val || val === '__NONE__' ? '' : val;
                      setCompanyId(nextId);
                      const comp = nextId ? companyMap.get(nextId) : undefined;
                      if (comp && showInvoices) {
                        setTaxCode(comp.taxCode ?? '');
                        setAddress(comp.address ?? '');
                      }
                    }}
                    options={[
                      { value: '__NONE__', label: t('noCompanyOption') },
                      ...catalog.companies.map((c) => ({
                        value: c.id,
                        label: `${c.code} — ${c.name}`,
                      })),
                    ]}
                  />
                </FormField>

                {showInvoices ? (
                  <>
                    <FormField label={t('taxCodeLabel')} htmlFor="inv-tax-code">
                      <Input
                        id="inv-tax-code"
                        data-testid="invoice-tax-code"
                        value={taxCode}
                        onChange={(e) => setTaxCode(e.target.value)}
                        placeholder={t('taxCodePlaceholder')}
                      />
                    </FormField>

                    <FormField
                      label={t('addressLabel')}
                      htmlFor="inv-address"
                      className="sm:col-span-2"
                    >
                      <Input
                        id="inv-address"
                        data-testid="invoice-address"
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder={t('addressPlaceholder')}
                      />
                    </FormField>
                  </>
                ) : null}
              </CardContent>
            </Card>

            <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as FolioTabKey)}>
              <TabsList className="w-full overflow-x-auto">
                <TabsTrigger value="charges" data-testid="folio-tab-charges">
                  <Banknote className="h-4 w-4" aria-hidden="true" />
                  <span>{t('tabs.charges')}</span>
                  <Badge variant="default" className="ml-1 font-[var(--font-mono)]">
                    {unbilledNights.length}
                  </Badge>
                </TabsTrigger>
                <TabsTrigger value="deposits" data-testid="folio-tab-deposits">
                  <Coins className="h-4 w-4" aria-hidden="true" />
                  <span>{t('tabs.deposits')}</span>
                  <Badge variant="default" className="ml-1 font-[var(--font-mono)]">
                    {folio.deposits.length}
                  </Badge>
                </TabsTrigger>
                <TabsTrigger value="invoices" data-testid="folio-tab-invoices">
                  <Receipt className="h-4 w-4" aria-hidden="true" />
                  <span>{t('tabs.invoices')}</span>
                  <Badge variant="default" className="ml-1 font-[var(--font-mono)]">
                    {invoicesList.length}
                  </Badge>
                </TabsTrigger>
              </TabsList>

              {/* Tab 1: Room Charges + Transfers */}
              <TabsContent value="charges" className="space-y-4">
                <Card>
                  <CardHeader className="pb-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <CardTitle className="text-[var(--text-md)]">
                          {t('chargesTitle')}
                        </CardTitle>
                        <CardDescription>
                          {showInvoices ? t('chargesDesc') : t('chargesPaymentDesc')}
                        </CardDescription>
                      </div>

                      <label className="inline-flex max-xl:min-h-[44px] cursor-pointer items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--color-brand-200)] bg-[var(--color-brand-50)] px-3 py-1.5 text-xs font-semibold text-[var(--color-brand-800)]">
                        <Checkbox
                          checked={wholeGroup}
                          disabled={unbilledNights.length === 0 && unbilledIncomingTransfers.length === 0}
                          onCheckedChange={(v) => toggleWholeGroup(Boolean(v))}
                          data-testid="folio-whole-group-checkbox"
                        />
                        <span>
                          {showInvoices ? t('wholeGroupOption') : t('wholeGroupPaymentOption')}
                        </span>
                      </label>
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-4">
                    {effectiveNightError ? (
                      <div
                        role="alert"
                        data-testid="folio-effective-offset-error"
                        className="flex items-start gap-2 rounded-[var(--radius-sm)] border border-[var(--color-danger-200)] bg-[var(--color-danger-50)] px-3 py-2 text-xs font-medium text-[var(--color-danger-700)]"
                      >
                        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{effectiveNightError}</span>
                      </div>
                    ) : null}

                    {folio.rooms.map((room, rIdx) => {
                      const slot = reservation.rooms.find((r) => r.id === room.reservationRoomId);
                      if (!slot) return null;
                      const roomLines = folio.lines.filter(
                        (l) => l.reservationRoomId === room.reservationRoomId,
                      );
                      const roomUnbilled = roomLines.filter((l) => !l.invoiced);
                      const allRoomSelected =
                        roomUnbilled.length > 0 &&
                        roomUnbilled.every((l) => effectiveSelectedNightIds.has(l.roomNightId));
                      const someRoomSelected =
                        roomUnbilled.some((l) => effectiveSelectedNightIds.has(l.roomNightId)) &&
                        !allRoomSelected;

                      return (
                        <div
                          key={room.reservationRoomId}
                          data-testid={`folio-room-card-${rIdx}`}
                          className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--color-border)]"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-border)] bg-[var(--color-surface-muted)] px-3.5 py-2.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <Checkbox
                                aria-label={
                                  showInvoices
                                    ? t('selectRoomAria', {
                                        room: room.roomNumber ?? slot.roomClassCode,
                                      })
                                    : t('selectRoomPaymentAria', {
                                        room: room.roomNumber ?? slot.roomClassCode,
                                      })
                                }
                                checked={
                                  allRoomSelected
                                    ? true
                                    : someRoomSelected
                                      ? 'indeterminate'
                                      : false
                                }
                                disabled={roomUnbilled.length === 0}
                                onCheckedChange={(v) =>
                                  toggleRoomNights(room.reservationRoomId, Boolean(v))
                                }
                                data-testid={`folio-room-checkbox-${room.reservationRoomId}`}
                              />
                              <span className="font-semibold text-[var(--color-text)]">
                                {room.roomNumber
                                  ? `${tCommon('room')} ${room.roomNumber}`
                                  : `${tDetail('header.unassignedSlot')} #${rIdx + 1}`}
                              </span>
                              <Badge variant="outline" className="font-[var(--font-mono)]">
                                {slot.roomClassCode}
                              </Badge>
                              <Badge variant={getRoomStatusBadgeVariant(slot.status)} size="sm">
                                {tDetail(`statuses.${slot.status}`)}
                              </Badge>
                            </div>

                            <div className="flex flex-wrap items-center gap-3 text-xs">
                              <span>
                                <span className="text-[var(--color-text-muted)]">
                                  {t('roomRemainingLabel')}:{' '}
                                </span>
                                <strong
                                  className={cn(
                                    'font-[var(--font-mono)] tabular-nums',
                                    room.remainingVnd > 0
                                      ? 'text-[var(--color-danger-700)]'
                                      : room.remainingVnd < 0
                                        ? 'text-[var(--color-warning-700)]'
                                        : 'text-[var(--color-success-700)]',
                                  )}
                                >
                                  {formatVnd(room.remainingVnd)} ₫
                                </strong>
                              </span>
                              {slot.status !== 'CANCELLED' &&
                              slot.status !== 'NO_SHOW' &&
                              room.remainingVnd > 0 &&
                              roomUnbilled.length > 0 ? (
                                <Button
                                  type="button"
                                  size="xs"
                                  variant="outline"
                                  onClick={() => {
                                    setTransferInitialRoomId(room.reservationRoomId);
                                    setTransferDialogOpen(true);
                                  }}
                                  leftIcon={<ArrowRightLeft className="h-3 w-3" aria-hidden="true" />}
                                  data-testid={`folio-room-transfer-${room.reservationRoomId}`}
                                >
                                  {tTr('transferFromRoomBtn')}
                                </Button>
                              ) : null}
                            </div>
                          </div>

                          {roomLines.length === 0 ? (
                            <div className="px-3.5 py-3 text-xs text-[var(--color-text-muted)]">
                              {t('noNightsInRoom')}
                            </div>
                          ) : (
                            <div className="overflow-x-auto">
                              <table className="w-full border-collapse text-left text-xs">
                                <thead>
                                  <tr className="border-b border-[var(--color-border-subtle)] bg-[var(--color-surface)] text-[11px] font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                                    <th className="w-10 px-3 py-2 text-center" />
                                    <th className="px-3 py-2">{t('colStayDate')}</th>
                                    <th className="px-3 py-2 text-right">{t('colRoomRate')}</th>
                                    <th className="px-3 py-2 text-right">{t('colDiscount')}</th>
                                    <th className="px-3 py-2 text-right">{t('colNetAmount')}</th>
                                    <th className="px-3 py-2 text-right">{t('colBillableAmount')}</th>
                                    <th className="px-3 py-2 text-center">{tCommon('status')}</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-[var(--color-border-subtle)]">
                                  {roomLines.map((line) => {
                                    const eff = effectiveNightMap.get(line.roomNightId);
                                    const effectiveAmount =
                                      eff?.effectiveAmountVnd ?? line.amountVnd;
                                    const isChecked =
                                      !line.invoiced &&
                                      effectiveSelectedNightIds.has(line.roomNightId);

                                    return (
                                      <tr
                                        key={line.roomNightId}
                                        data-testid={`folio-night-row-${line.roomNightId}`}
                                        className={cn(
                                          line.invoiced
                                            ? 'bg-slate-50/80 text-[var(--color-text-muted)]'
                                            : isChecked
                                              ? 'bg-[var(--color-brand-50)]/60'
                                              : 'hover:bg-[var(--color-surface-hover)]',
                                        )}
                                      >
                                        <td className="px-3 py-2 text-center">
                                          <Checkbox
                                            aria-label={t('selectNightAria', {
                                              date: formatDisplayDate(line.stayDate),
                                            })}
                                            checked={isChecked}
                                            disabled={line.invoiced}
                                            onCheckedChange={(v) =>
                                              toggleSingleNight(line.roomNightId, Boolean(v))
                                            }
                                            data-testid={`folio-night-checkbox-${line.roomNightId}`}
                                          />
                                        </td>
                                        <td className="px-3 py-2 font-[var(--font-mono)] font-medium tabular-nums">
                                          {formatDisplayDate(line.stayDate)}
                                        </td>
                                        <td className="px-3 py-2 text-right font-[var(--font-mono)] tabular-nums">
                                          {formatVnd(line.priceVnd)} ₫
                                        </td>
                                        <td className="px-3 py-2 text-right font-[var(--font-mono)] tabular-nums">
                                          {line.discountVnd > 0
                                            ? `-${formatVnd(line.discountVnd)} ₫`
                                            : '0 ₫'}
                                        </td>
                                        <td className="px-3 py-2 text-right font-[var(--font-mono)] tabular-nums">
                                          {formatVnd(line.amountVnd)} ₫
                                        </td>
                                        <td className="px-3 py-2 text-right font-[var(--font-mono)] font-semibold tabular-nums">
                                          {formatVnd(effectiveAmount)} ₫
                                          {eff && eff.transferDeductionVnd > 0 ? (
                                            <span className="ml-1 text-[10px] font-normal text-[var(--color-info-700)]">
                                              (-{formatVnd(eff.transferDeductionVnd)})
                                            </span>
                                          ) : null}
                                        </td>
                                        <td className="px-3 py-2 text-center">
                                          {line.invoiced ? (
                                            <Badge variant="info" size="sm">
                                              {showInvoices
                                                ? t('nightInvoicedBadge')
                                                : t('nightPaidBadge')}
                                            </Badge>
                                          ) : (
                                            <Badge variant="warning" size="sm">
                                              {showInvoices
                                                ? t('nightUnbilledBadge')
                                                : t('nightUnpaidBadge')}
                                            </Badge>
                                          )}
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {/* Incoming & Outgoing Payment Transfers */}
                    {folio.transfers.length > 0 ? (
                      <div
                        className="space-y-3 rounded-[var(--radius-md)] border border-[var(--color-border)] p-3.5"
                        data-testid="folio-transfers-section"
                      >
                        <div className="text-xs font-bold uppercase tracking-wide text-[var(--color-text-secondary)]">
                          {tTr('sectionTitle')}
                        </div>

                        {incomingTransfers.length > 0 ? (
                          <div className="space-y-1.5">
                            <div className="text-xs font-semibold text-[var(--color-text)]">
                              {tTr('incomingTitle')}
                            </div>
                            <div className="divide-y divide-[var(--color-border-subtle)] rounded-[var(--radius-sm)] border border-[var(--color-border-subtle)]">
                              {incomingTransfers.map((tr) => {
                                const isPaid = paidTransferIdSet.has(tr.id);
                                const isActive = tr.status === 'ACTIVE';
                                const selectable = isActive && !isPaid;
                                const checked =
                                  selectable && effectiveSelectedTransferIds.has(tr.id);
                                return (
                                  <div
                                    key={tr.id}
                                    data-testid={`transfer-in-row-${tr.id}`}
                                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                                  >
                                    <div className="flex items-center gap-2.5">
                                      <Checkbox
                                        aria-label={tTr('selectTransferAria')}
                                        checked={checked}
                                        disabled={!selectable}
                                        onCheckedChange={(v) =>
                                          toggleIncomingTransfer(tr.id, Boolean(v))
                                        }
                                        data-testid={`transfer-checkbox-${tr.id}`}
                                      />
                                      <div>
                                        <div className="font-medium">
                                          {tTr('incomingItemLabel', {
                                            amount: formatVnd(tr.amountVnd),
                                          })}
                                        </div>
                                        <div className="text-[11px] text-[var(--color-text-muted)]">
                                          {tCommon('creator')}: {tr.createdByName ?? '—'} ·{' '}
                                          {formatDisplayDateTime(tr.createdAt)}
                                          {tr.cancelledByName
                                            ? ` · ${tCommon('canceller')}: ${tr.cancelledByName} (${tr.cancelReason ?? ''})`
                                            : ''}
                                        </div>
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-2">
                                      <Badge variant={getTransferStatusBadgeVariant(tr.status)} size="sm">
                                        {isPaid
                                          ? showInvoices
                                            ? tTr('statusSettled')
                                            : t('nightPaidBadge')
                                          : tTr(`status.${tr.status}`)}
                                      </Badge>
                                      {isActive && !isPaid ? (
                                        <Button
                                          type="button"
                                          size="xs"
                                          variant="ghost"
                                          className="text-[var(--color-danger-600)]"
                                          onClick={() => {
                                            setCancelTransferError(null);
                                            setCancelTransferTarget(tr);
                                          }}
                                          data-testid={`cancel-transfer-${tr.id}`}
                                        >
                                          {tTr('cancelBtn')}
                                        </Button>
                                      ) : null}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        ) : null}

                        {outgoingTransfers.length > 0 ? (
                          <div className="space-y-1.5">
                            <div className="text-xs font-semibold text-[var(--color-text)]">
                              {tTr('outgoingTitle')}
                            </div>
                            <div className="divide-y divide-[var(--color-border-subtle)] rounded-[var(--radius-sm)] border border-[var(--color-border-subtle)]">
                              {outgoingTransfers.map((tr) => {
                                const isActive = tr.status === 'ACTIVE';
                                return (
                                  <div
                                    key={tr.id}
                                    data-testid={`transfer-out-row-${tr.id}`}
                                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                                  >
                                    <div>
                                      <div className="font-medium">
                                        {tTr('outgoingItemLabel', {
                                          amount: formatVnd(tr.amountVnd),
                                        })}
                                      </div>
                                      <div className="text-[11px] text-[var(--color-text-muted)]">
                                        {tCommon('creator')}: {tr.createdByName ?? '—'} ·{' '}
                                        {formatDisplayDateTime(tr.createdAt)}
                                        {tr.cancelledByName
                                          ? ` · ${tCommon('canceller')}: ${tr.cancelledByName} (${tr.cancelReason ?? ''})`
                                          : ''}
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-2">
                                      <Badge variant={getTransferStatusBadgeVariant(tr.status)} size="sm">
                                        {tTr(`status.${tr.status}`)}
                                      </Badge>
                                      {isActive ? (
                                        <Button
                                          type="button"
                                          size="xs"
                                          variant="ghost"
                                          className="text-[var(--color-danger-600)]"
                                          onClick={() => {
                                            setCancelTransferError(null);
                                            setCancelTransferTarget(tr);
                                          }}
                                          data-testid={`cancel-transfer-${tr.id}`}
                                        >
                                          {tTr('cancelBtn')}
                                        </Button>
                                      ) : null}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </CardContent>
                </Card>
              </TabsContent>

              {/* Tab 2: Deposits + Đổi trừ */}
              <TabsContent value="deposits" className="space-y-4">
                <Card>
                  <CardHeader className="pb-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <CardTitle className="text-[var(--text-md)]">
                          {t('depositsTabTitle')}
                        </CardTitle>
                        <CardDescription>{t('depositsTabDesc')}</CardDescription>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        onClick={() => setCollectDepositOpen(true)}
                        leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                        data-testid="deposits-tab-collect-btn"
                      >
                        {tDep('collectBtn')}
                      </Button>
                    </div>
                  </CardHeader>

                  <CardContent>
                    {folio.deposits.length === 0 ? (
                      <div className="py-8 text-center text-sm text-[var(--color-text-muted)]">
                        {tDep('emptyTitle')}
                      </div>
                    ) : (
                      <div className="overflow-x-auto rounded-[var(--radius-md)] border border-[var(--color-border)]">
                        <table className="w-full border-collapse text-left text-xs">
                          <thead>
                            <tr className="border-b border-[var(--color-border)] bg-[var(--color-surface-muted)] text-[11px] font-semibold uppercase tracking-wide text-[var(--color-text-secondary)]">
                              <th className="px-3 py-2">{tDep('colCode')}</th>
                              <th className="px-3 py-2">{tDep('colReceivedAt')}</th>
                              <th className="px-3 py-2">{tCommon('paymentMethod')}</th>
                              <th className="px-3 py-2 text-right">{tDep('colAmount')}</th>
                              <th className="px-3 py-2 text-right">{tDep('colAvailable')}</th>
                              <th className="px-3 py-2 text-right">{t('colApplyDeposit')}</th>
                              <th className="px-3 py-2">{tCommon('status')}</th>
                              <th className="px-3 py-2">{tCommon('cashier')}</th>
                              <th className="px-3 py-2 text-right">{tCommon('actions')}</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--color-border-subtle)]">
                            {folio.deposits.map((dep) => {
                              const applicable = isDepositApplicableToSelection(
                                dep,
                                selectedRoomIds,
                                wholeGroup,
                                activeRoomIds,
                              );
                              const currentApplied = appliedDeposits[dep.id] ?? 0;

                              return (
                                <tr key={dep.id} data-testid={`folio-deposit-row-${dep.code}`}>
                                  <td className="px-3 py-2 font-[var(--font-mono)] font-bold">
                                    {dep.code}
                                  </td>
                                  <td className="px-3 py-2 font-[var(--font-mono)] whitespace-nowrap">
                                    {formatDisplayDateTime(dep.receivedAt)}
                                  </td>
                                  <td className="px-3 py-2">
                                    {methodMap.get(dep.paymentMethodId) ?? '—'}
                                  </td>
                                  <td className="px-3 py-2 text-right font-[var(--font-mono)] tabular-nums">
                                    {dep.currencyCode === 'USD' ? (
                                      <div>
                                        <div>${dep.amountUsd}</div>
                                        <div className="text-[11px] text-[var(--color-text-muted)]">
                                          {formatVnd(dep.amountVnd)} ₫
                                        </div>
                                      </div>
                                    ) : (
                                      `${formatVnd(dep.amountVnd)} ₫`
                                    )}
                                  </td>
                                  <td className="px-3 py-2 text-right font-[var(--font-mono)] font-semibold tabular-nums">
                                    {formatVnd(dep.availableVnd)} ₫
                                  </td>
                                  <td className="px-3 py-2 text-right">
                                    {dep.availableVnd > 0 && dep.status !== 'CANCELLED' ? (
                                      <div className="ml-auto flex max-w-[190px] items-center justify-end gap-1">
                                        <MoneyInput
                                          aria-label={t('applyDepositAria', { code: dep.code })}
                                          data-testid={`apply-deposit-input-${dep.code}`}
                                          size="sm"
                                          currency="VND"
                                          min={0}
                                          max={dep.availableVnd}
                                          disabled={!applicable}
                                          value={currentApplied > 0 ? currentApplied : null}
                                          onValueChange={(val) =>
                                            setAppliedDeposits((prev) => ({
                                              ...prev,
                                              [dep.id]: Math.min(
                                                dep.availableVnd,
                                                Math.max(0, val ?? 0),
                                              ),
                                            }))
                                          }
                                        />
                                        <Button
                                          type="button"
                                          size="xs"
                                          variant="outline"
                                          disabled={!applicable}
                                          data-testid={`apply-deposit-max-${dep.code}`}
                                          onClick={() => {
                                            const maxPossible = Math.min(
                                              dep.availableVnd,
                                              Math.max(0, selectedLinesTotalVnd - appliedDepositsTotalVnd + currentApplied),
                                            );
                                            setAppliedDeposits((prev) => ({
                                              ...prev,
                                              [dep.id]: maxPossible,
                                            }));
                                          }}
                                        >
                                          {t('applyMaxBtn')}
                                        </Button>
                                      </div>
                                    ) : (
                                      <span className="text-[var(--color-text-muted)]">—</span>
                                    )}
                                  </td>
                                  <td className="px-3 py-2">
                                    <Badge variant={getDepositStatusBadgeVariant(dep.status)} size="sm">
                                      {tDep(`status.${dep.status}`)}
                                    </Badge>
                                    {dep.cancelledByName ? (
                                      <div className="mt-0.5 text-[11px] text-[var(--color-danger-700)]">
                                        {dep.cancelledByName}
                                      </div>
                                    ) : null}
                                  </td>
                                  <td className="px-3 py-2">
                                    <div>{dep.cashierName ?? dep.createdByName ?? '—'}</div>
                                    {dep.refundedByName ? (
                                      <div className="text-[11px] text-[var(--color-text-muted)]">
                                        {tCommon('refunder')}: {dep.refundedByName}
                                      </div>
                                    ) : null}
                                  </td>
                                  <td className="px-3 py-2 text-right whitespace-nowrap">
                                    <div className="flex items-center justify-end gap-1">
                                      <Button
                                        type="button"
                                        size="xs"
                                        variant="ghost"
                                        onClick={() => setPrintDepositTarget(dep)}
                                        data-testid={`print-deposit-${dep.code}`}
                                      >
                                        <Printer className="h-3 w-3" aria-hidden="true" />
                                      </Button>
                                      {dep.availableVnd > 0 && dep.status !== 'CANCELLED' ? (
                                        <Button
                                          type="button"
                                          size="xs"
                                          variant="outline"
                                          onClick={() => setRefundTarget(dep)}
                                          data-testid={`refund-deposit-${dep.code}`}
                                        >
                                          {tDep('refundBtn')}
                                        </Button>
                                      ) : null}
                                      {dep.status === 'ACTIVE' &&
                                      dep.availableVnd === dep.amountVnd &&
                                      dep.refundAmount === 0 &&
                                      dep.refundAmountUsd === '0.00' ? (
                                        <Button
                                          type="button"
                                          size="xs"
                                          variant="ghost"
                                          className="text-[var(--color-danger-600)]"
                                          onClick={() => {
                                            setCancelDepositError(null);
                                            setCancelDepositTarget(dep);
                                          }}
                                          data-testid={`cancel-deposit-${dep.code}`}
                                        >
                                          {tDep('cancelBtn')}
                                        </Button>
                                      ) : null}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>

              {/* Tab 3: Paid History (Invoices / Payments) */}
              <TabsContent value="invoices" className="space-y-4">
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-[var(--text-md)]">
                      {showInvoices ? t('invoicesTabTitle') : t('paymentsTabTitle')}
                    </CardTitle>
                    <CardDescription>
                      {showInvoices ? t('invoicesTabDesc') : t('paymentsTabDesc')}
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    {invoicesList.length === 0 ? (
                      <div className="py-8 text-center text-sm text-[var(--color-text-muted)]">
                        {tInv('emptyTitle')}
                      </div>
                    ) : (
                      <div className="overflow-x-auto rounded-[var(--radius-md)] border border-[var(--color-border)]">
                        <table className="w-full border-collapse text-left text-xs">
                          <thead>
                            <tr className="border-b border-[var(--color-border)] bg-[var(--color-surface-muted)] text-[11px] font-semibold uppercase tracking-wide text-[var(--color-text-secondary)]">
                              <th className="px-3 py-2">
                                {showInvoices ? tInv('colCode') : t('paymentColCode')}
                              </th>
                              <th className="px-3 py-2">{tInv('colPaidAt')}</th>
                              {showInvoices ? (
                                <th className="px-3 py-2">{tInv('colType')}</th>
                              ) : null}
                              <th className="px-3 py-2 text-right">{tInv('colTotal')}</th>
                              <th className="px-3 py-2 text-right">{tInv('colPaid')}</th>
                              <th className="px-3 py-2 text-right">{tInv('colRemaining')}</th>
                              <th className="px-3 py-2">{tCommon('status')}</th>
                              <th className="px-3 py-2">{tCommon('cashier')} / {tCommon('canceller')}</th>
                              <th className="px-3 py-2 text-right">{tCommon('actions')}</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--color-border-subtle)]">
                            {invoicesList.map((inv) => (
                              <tr key={inv.id} data-testid={`folio-invoice-row-${inv.code}`}>
                                <td className="px-3 py-2 font-[var(--font-mono)] font-bold">
                                  {inv.code}
                                </td>
                                <td className="px-3 py-2 font-[var(--font-mono)] whitespace-nowrap">
                                  {formatDisplayDateTime(inv.paidAt)}
                                </td>
                                {showInvoices ? (
                                  <td className="px-3 py-2">
                                    <Badge variant="outline" size="sm">
                                      {inv.receiptType}
                                    </Badge>
                                  </td>
                                ) : null}
                                <td className="px-3 py-2 text-right font-[var(--font-mono)] tabular-nums">
                                  {formatVnd(inv.totalVnd)} ₫
                                </td>
                                <td className="px-3 py-2 text-right font-[var(--font-mono)] font-semibold tabular-nums">
                                  {formatVnd(inv.paidVnd)} ₫
                                </td>
                                <td
                                  className={cn(
                                    'px-3 py-2 text-right font-[var(--font-mono)] font-semibold tabular-nums',
                                    inv.remainingVnd < 0 && 'text-[var(--color-warning-700)]',
                                  )}
                                >
                                  {formatVnd(inv.remainingVnd)} ₫
                                </td>
                                <td className="px-3 py-2">
                                  <Badge variant={getInvoiceStatusBadgeVariant(inv.status)} size="sm">
                                    {tInv(`status.${inv.status}`)}
                                  </Badge>
                                </td>
                                <td className="px-3 py-2">
                                  <div>{inv.cashierName ?? inv.createdByName ?? '—'}</div>
                                  {inv.status === 'CANCELLED' ? (
                                    <div className="text-[11px] text-[var(--color-danger-700)]">
                                      {tCommon('canceller')}: {inv.cancelledByName ?? '—'} (
                                      {inv.cancelledAt
                                        ? formatDisplayDateTime(inv.cancelledAt)
                                        : '—'}
                                      ) · {inv.cancelReason ?? ''}
                                    </div>
                                  ) : null}
                                </td>
                                <td className="px-3 py-2 text-right whitespace-nowrap">
                                  <div className="flex items-center justify-end gap-1">
                                    {showInvoices ? (
                                      <Button
                                        type="button"
                                        size="xs"
                                        variant="outline"
                                        onClick={() => setPrintInvoiceTarget(inv)}
                                        leftIcon={<Printer className="h-3 w-3" aria-hidden="true" />}
                                        data-testid={`print-invoice-${inv.code}`}
                                      >
                                        {tCommon('print')}
                                      </Button>
                                    ) : null}
                                    {inv.status === 'PAID' ? (
                                      <Button
                                        type="button"
                                        size="xs"
                                        variant="ghost"
                                        className="text-[var(--color-danger-600)]"
                                        onClick={() => {
                                          setCancelInvoiceError(null);
                                          setCancelInvoiceTarget(inv);
                                        }}
                                        leftIcon={<Ban className="h-3 w-3" aria-hidden="true" />}
                                        data-testid={`cancel-invoice-${inv.code}`}
                                      >
                                        {showInvoices ? tInv('cancelBtn') : t('cancelPaymentBtn')}
                                      </Button>
                                    ) : null}
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>
          </div>

          {/* Right column: Summary + Split Payment Checkout */}
          <div className="space-y-4">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-[var(--text-md)]">{t('summaryTitle')}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[var(--color-text-muted)]">{t('summaryRoomTotal')}</span>
                  <span className="font-[var(--font-mono)] tabular-nums">
                    {formatVnd(folio.totalVnd)} ₫
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[var(--color-text-muted)]">{t('summaryDiscount')}</span>
                  <span className="font-[var(--font-mono)] tabular-nums">
                    {folio.discountVnd > 0 ? '-' : ''}
                    {formatVnd(folio.discountVnd)} ₫
                  </span>
                </div>
                {folio.transfersInVnd > 0 ? (
                  <div className="flex items-center justify-between text-[var(--color-info-700)]">
                    <span>{t('summaryTransferIn')}</span>
                    <span className="font-[var(--font-mono)] tabular-nums">
                      +{formatVnd(folio.transfersInVnd)} ₫
                    </span>
                  </div>
                ) : null}
                {folio.transfersOutVnd > 0 ? (
                  <div className="flex items-center justify-between text-[var(--color-info-700)]">
                    <span>{t('summaryTransferOut')}</span>
                    <span className="font-[var(--font-mono)] tabular-nums">
                      -{formatVnd(folio.transfersOutVnd)} ₫
                    </span>
                  </div>
                ) : null}
                <div className="flex items-center justify-between">
                  <span className="text-[var(--color-text-muted)]">{t('summaryDeposits')}</span>
                  <span className="font-[var(--font-mono)] tabular-nums">
                    {folio.depositVnd > 0 ? '-' : ''}
                    {formatVnd(folio.depositVnd)} ₫
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[var(--color-text-muted)]">{t('summaryPaid')}</span>
                  <span className="font-[var(--font-mono)] tabular-nums">
                    {folio.paidVnd > 0 ? '-' : ''}
                    {formatVnd(folio.paidVnd)} ₫
                  </span>
                </div>
                <div className="flex items-center justify-between border-t border-[var(--color-border)] pt-2 text-sm font-bold">
                  <span>
                    {folio.remainingVnd < 0
                      ? t('summaryRefundDue')
                      : t('summaryRemaining')}
                  </span>
                  <span
                    data-testid="folio-remaining-total"
                    className={cn(
                      'font-[var(--font-mono)] tabular-nums',
                      folio.remainingVnd > 0
                        ? 'text-[var(--color-danger-700)]'
                        : folio.remainingVnd < 0
                          ? 'text-[var(--color-warning-700)]'
                          : 'text-[var(--color-success-700)]',
                    )}
                  >
                    {formatVnd(folio.remainingVnd)} ₫
                  </span>
                </div>
              </CardContent>
            </Card>

            <Card>
              <form onSubmit={(e) => void handleSubmitInvoice(e)}>
                <CardHeader className="pb-2">
                  <CardTitle className="text-[var(--text-md)]">
                    {showInvoices ? t('checkoutPanelTitle') : t('checkoutPaymentPanelTitle')}
                  </CardTitle>
                  <CardDescription>
                    {t('selectedSummaryDesc', {
                      nights: effectiveSelectedNightIds.size,
                      transfers: effectiveSelectedTransferIds.size,
                    })}
                  </CardDescription>
                </CardHeader>

                <CardContent className="space-y-3">
                  {submitError ? (
                    <div
                      role="alert"
                      data-testid="invoice-submit-error"
                      className="flex items-start gap-2 rounded-[var(--radius-sm)] border border-[var(--color-danger-200)] bg-[var(--color-danger-50)] px-3 py-2 text-xs font-medium text-[var(--color-danger-700)]"
                    >
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{submitError}</span>
                    </div>
                  ) : null}

                  <div className="space-y-1.5 rounded-[var(--radius-sm)] border border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] p-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-[var(--color-text-muted)]">{t('selectedChargesLabel')}</span>
                      <span
                        data-testid="invoice-selected-gross"
                        className="font-[var(--font-mono)] font-semibold tabular-nums"
                      >
                        {formatVnd(selectedLinesTotalVnd)} ₫
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[var(--color-text-muted)]">{t('appliedDepositTotalLabel')}</span>
                      <span
                        data-testid="invoice-applied-deposits"
                        className="font-[var(--font-mono)] tabular-nums"
                      >
                        {appliedDepositsTotalVnd > 0 ? '-' : ''}
                        {formatVnd(appliedDepositsTotalVnd)} ₫
                      </span>
                    </div>
                    {priorBalanceOffsetVnd !== 0 ? (
                      <>
                        <div className="flex items-center justify-between">
                          <span className="text-[var(--color-text-muted)]">
                            {showInvoices ? t('invoiceSubtotalLabel') : t('paymentSubtotalLabel')}
                          </span>
                          <span
                            data-testid="invoice-subtotal-due"
                            className="font-[var(--font-mono)] tabular-nums"
                          >
                            {formatVnd(invoiceTotalVnd)} ₫
                          </span>
                        </div>
                        <div
                          className={cn(
                            'flex items-center justify-between',
                            priorBalanceOffsetVnd < 0
                              ? 'text-[var(--color-warning-700)]'
                              : 'text-[var(--color-danger-700)]',
                          )}
                        >
                          <span>
                            {priorBalanceOffsetVnd < 0
                              ? t('priorOverpaymentLabel')
                              : t('priorUnderpaymentLabel')}
                          </span>
                          <span
                            data-testid="invoice-prior-balance-offset"
                            className="font-[var(--font-mono)] font-semibold tabular-nums"
                          >
                            {priorBalanceOffsetVnd > 0 ? '+' : ''}
                            {formatVnd(priorBalanceOffsetVnd)} ₫
                          </span>
                        </div>
                      </>
                    ) : null}
                    <div className="flex items-center justify-between border-t border-[var(--color-border)] pt-1.5 text-sm font-bold">
                      <span>
                        {showInvoices ? t('invoiceTotalDueLabel') : t('paymentTotalDueLabel')}
                      </span>
                      <span
                        data-testid="invoice-total-due"
                        className="font-[var(--font-mono)] text-[var(--color-brand-700)] tabular-nums"
                      >
                        {formatVnd(effectiveInvoiceDueVnd)} ₫
                      </span>
                    </div>
                  </div>

                  {/* Print flag defaults for this invoice */}
                  {showInvoices ? (
                    <div className="space-y-1.5 rounded-[var(--radius-sm)] border border-[var(--color-border-subtle)] p-2.5 text-xs">
                      <div className="font-semibold text-[var(--color-text-secondary)]">
                        {tPrint('optionsLabel')}
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <label className="inline-flex max-xl:min-h-[44px] cursor-pointer items-center gap-1.5">
                          <Checkbox
                            checked={printFlags.hidePrice}
                            onCheckedChange={(v) =>
                              setPrintFlags((p) => ({ ...p, hidePrice: Boolean(v) }))
                            }
                          />
                          <span>{tPrint('flagHidePrice')}</span>
                        </label>
                        <label className="inline-flex max-xl:min-h-[44px] cursor-pointer items-center gap-1.5">
                          <Checkbox
                            checked={printFlags.groupByPrice}
                            onCheckedChange={(v) =>
                              setPrintFlags((p) => ({ ...p, groupByPrice: Boolean(v) }))
                            }
                          />
                          <span>{tPrint('flagGroupByPrice')}</span>
                        </label>
                        <label className="inline-flex max-xl:min-h-[44px] cursor-pointer items-center gap-1.5">
                          <Checkbox
                            checked={printFlags.multipleCurrencies}
                            onCheckedChange={(v) =>
                              setPrintFlags((p) => ({ ...p, multipleCurrencies: Boolean(v) }))
                            }
                          />
                          <span>{tPrint('flagMultiCurrency')}</span>
                        </label>
                        <label className="inline-flex max-xl:min-h-[44px] cursor-pointer items-center gap-1.5">
                          <Checkbox
                            checked={printFlags.combineRooms}
                            onCheckedChange={(v) =>
                              setPrintFlags((p) => ({ ...p, combineRooms: Boolean(v) }))
                            }
                          />
                          <span>{tPrint('flagCombineRooms')}</span>
                        </label>
                      </div>
                    </div>
                  ) : null}

                  {/* Split Payment Rows */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[var(--color-text)]">
                        {t('splitPaymentsTitle')}
                      </span>
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        onClick={handleAddPaymentRow}
                        leftIcon={<Plus className="h-3 w-3" aria-hidden="true" />}
                        data-testid="add-payment-row-btn"
                      >
                        {t('addPaymentRowBtn')}
                      </Button>
                    </div>

                    {paymentRows.map((row, idx) => {
                      const rowVnd = paymentRowVnd(row);
                      return (
                        <div
                          key={row.key}
                          data-testid={`payment-row-${idx}`}
                          className="space-y-2 rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] p-2.5 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[var(--color-text-muted)]">
                              #{idx + 1}
                            </span>
                            <div className="flex items-center gap-1.5">
                              {row.currencyCode === 'VND' ? (
                                <Button
                                  type="button"
                                  size="xs"
                                  variant="ghost"
                                  onClick={() => handleFillExactOnRow(row.key)}
                                  data-testid={`payment-fill-exact-${idx}`}
                                >
                                  {t('fillExactBtn')}
                                </Button>
                              ) : null}
                              {paymentRows.length > 1 ? (
                                <Button
                                  type="button"
                                  size="xs"
                                  variant="ghost"
                                  aria-label={t('removePaymentRowAria')}
                                  className="text-[var(--color-danger-600)]"
                                  onClick={() =>
                                    setPaymentRows((prev) =>
                                      prev.filter((r) => r.key !== row.key),
                                    )
                                  }
                                >
                                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                                </Button>
                              ) : null}
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <Select
                              aria-label={`${tCommon('paymentMethod')} #${idx + 1}`}
                              value={row.paymentMethodId || null}
                              onValueChange={(v) =>
                                setPaymentRows((prev) =>
                                  prev.map((r) =>
                                    r.key === row.key
                                      ? { ...r, paymentMethodId: v ?? r.paymentMethodId }
                                      : r,
                                  ),
                                )
                              }
                              options={catalog.paymentMethods.map((m) => ({
                                value: m.id,
                                label: m.name,
                              }))}
                            />

                            <Select
                              aria-label={`${tCommon('currency')} #${idx + 1}`}
                              value={row.currencyCode}
                              onValueChange={(v) =>
                                setPaymentRows((prev) =>
                                  prev.map((r) =>
                                    r.key === row.key
                                      ? {
                                          ...r,
                                          currencyCode: (v as CurrencyCode) ?? 'VND',
                                          amountVnd: v === 'VND' ? r.amountVnd : 0,
                                          amountUsd: v === 'USD' ? r.amountUsd : '0.00',
                                        }
                                      : r,
                                  ),
                                )
                              }
                              options={[
                                { value: 'VND', label: 'VND' },
                                { value: 'USD', label: 'USD' },
                              ]}
                            />
                          </div>

                          {row.currencyCode === 'VND' ? (
                            <MoneyInput
                              aria-label={`${tCommon('amountVnd')} #${idx + 1}`}
                              data-testid={`payment-vnd-input-${idx}`}
                              size="sm"
                              currency="VND"
                              min={0}
                              value={row.amountVnd}
                              onValueChange={(val) =>
                                setPaymentRows((prev) =>
                                  prev.map((r) =>
                                    r.key === row.key ? { ...r, amountVnd: val } : r,
                                  ),
                                )
                              }
                            />
                          ) : (
                            <div className="grid grid-cols-2 gap-2">
                              <FormField label="USD" htmlFor={`pay-usd-${idx}`}>
                                <Input
                                  id={`pay-usd-${idx}`}
                                  data-testid={`payment-usd-input-${idx}`}
                                  size="sm"
                                  value={row.amountUsd}
                                  onChange={(e) =>
                                    setPaymentRows((prev) =>
                                      prev.map((r) =>
                                        r.key === row.key
                                          ? { ...r, amountUsd: e.target.value }
                                          : r,
                                      ),
                                    )
                                  }
                                  className="text-right font-[var(--font-mono)] tabular-nums"
                                />
                              </FormField>
                              <FormField label={tCommon('exchangeRate')} htmlFor={`pay-rate-${idx}`}>
                                <MoneyInput
                                  id={`pay-rate-${idx}`}
                                  data-testid={`payment-rate-input-${idx}`}
                                  size="sm"
                                  currency="VND"
                                  min={1}
                                  value={row.exchangeRate}
                                  onValueChange={(val) =>
                                    setPaymentRows((prev) =>
                                      prev.map((r) =>
                                        r.key === row.key ? { ...r, exchangeRate: val } : r,
                                      ),
                                    )
                                  }
                                />
                              </FormField>
                              <div className="col-span-2 flex items-center justify-between text-[11px] text-[var(--color-text-muted)]">
                                <span>{t('convertedVndLine')}</span>
                                <span
                                  data-testid={`payment-usd-converted-${idx}`}
                                  className="font-[var(--font-mono)] font-semibold text-[var(--color-text)]"
                                >
                                  {formatVnd(rowVnd)} ₫
                                </span>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Payment Balance Result */}
                  <div className="space-y-1 rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface-muted)] p-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-[var(--color-text-muted)]">{t('totalPaidInputLabel')}</span>
                      <span
                        data-testid="invoice-payments-total"
                        className="font-[var(--font-mono)] font-bold tabular-nums"
                      >
                        {formatVnd(paymentsTotalVnd)} ₫
                      </span>
                    </div>
                    {appliedCreditVnd > 0 ? (
                      <div className="flex items-center justify-between text-[var(--color-brand-700)]">
                        <span>{t('appliedCreditLabel')}</span>
                        <span
                          data-testid="invoice-applied-credit"
                          className="font-[var(--font-mono)] font-semibold tabular-nums"
                        >
                          {formatVnd(appliedCreditVnd)} ₫
                        </span>
                      </div>
                    ) : null}
                    <div className="flex items-center justify-between font-bold">
                      <span>
                        {invoiceRemainingDelta < 0
                          ? t('overpaymentRefundLabel')
                          : invoiceRemainingDelta > 0
                            ? t('underpaymentRemainingLabel')
                            : t('exactPaidLabel')}
                      </span>
                      <span
                        data-testid="invoice-balance-delta"
                        className={cn(
                          'font-[var(--font-mono)] tabular-nums',
                          invoiceRemainingDelta > 0
                            ? 'text-[var(--color-danger-700)]'
                            : invoiceRemainingDelta < 0
                              ? 'text-[var(--color-warning-700)]'
                              : 'text-[var(--color-success-700)]',
                        )}
                      >
                        {formatVnd(invoiceRemainingDelta)} ₫
                      </span>
                    </div>
                  </div>

                  <Button
                    type="submit"
                    variant="primary"
                    className="w-full"
                    loading={createInvoice.isPending}
                    disabled={!hasSelection || depositExceedsSelected}
                    data-testid="submit-invoice-btn"
                  >
                    {showInvoices
                      ? createInvoice.isPending
                        ? t('submittingInvoice')
                        : t('submitInvoiceBtn')
                      : createInvoice.isPending
                        ? t('submittingPayment')
                        : t('submitPaymentBtn')}
                  </Button>
                </CardContent>
              </form>
            </Card>
          </div>
        </div>
      </div>

      {/* Collect & Refund & Cancel Deposit Dialogs */}
      <CollectDepositDialog
        open={collectDepositOpen}
        onOpenChange={setCollectDepositOpen}
        catalog={catalog}
        initialReservation={reservation}
      />

      <RefundDepositDialog
        open={Boolean(refundTarget)}
        onOpenChange={(open) => !open && setRefundTarget(null)}
        deposit={refundTarget}
      />

      <FinanceCancelDialog
        open={Boolean(cancelDepositTarget)}
        onOpenChange={(open) => !open && setCancelDepositTarget(null)}
        title={tDep('cancelTitle', { code: cancelDepositTarget?.code ?? '' })}
        description={tDep('cancelDesc')}
        loading={cancelDeposit.isPending}
        errorMessage={cancelDepositError}
        testId="cancel-deposit-dialog"
        onConfirm={async (reason) => {
          if (!cancelDepositTarget) return;
          setCancelDepositError(null);
          try {
            const updated = await cancelDeposit.mutateAsync({
              id: cancelDepositTarget.id,
              input: { reason },
            });
            toast({ title: tDep('cancelSuccess', { code: updated.code }), variant: 'success' });
            setCancelDepositTarget(null);
          } catch (err) {
            setCancelDepositError(
              formatApiErrorMessage(err, tErrors, { context: 'finance', locale }),
            );
          }
        }}
      />

      {/* Transfer & Cancel Transfer Dialogs */}
      <PaymentTransferDialog
        open={transferDialogOpen}
        onOpenChange={setTransferDialogOpen}
        reservation={reservation}
        folio={folio}
        paidInvoices={paidInvoices}
        initialFromRoomId={transferInitialRoomId}
      />

      <FinanceCancelDialog
        open={Boolean(cancelTransferTarget)}
        onOpenChange={(open) => !open && setCancelTransferTarget(null)}
        title={tTr('cancelTitle')}
        description={tTr('cancelDesc', {
          amount: cancelTransferTarget ? formatVnd(cancelTransferTarget.amountVnd) : '0',
        })}
        loading={cancelTransfer.isPending}
        errorMessage={cancelTransferError}
        testId="cancel-transfer-dialog"
        onConfirm={async (reason) => {
          if (!cancelTransferTarget) return;
          setCancelTransferError(null);
          try {
            await cancelTransfer.mutateAsync({
              id: cancelTransferTarget.id,
              input: { reason },
              sourceReservationId: reservation.id,
            });
            toast({ title: tTr('cancelSuccess'), variant: 'success' });
            setCancelTransferTarget(null);
          } catch (err) {
            setCancelTransferError(
              formatApiErrorMessage(err, tErrors, { context: 'finance', locale }),
            );
          }
        }}
      />

      {/* Cancel Invoice Dialog */}
      <FinanceCancelDialog
        open={Boolean(cancelInvoiceTarget)}
        onOpenChange={(open) => !open && setCancelInvoiceTarget(null)}
        title={
          showInvoices
            ? tInv('cancelTitle', { code: cancelInvoiceTarget?.code ?? '' })
            : t('cancelPaymentTitle', { code: cancelInvoiceTarget?.code ?? '' })
        }
        description={showInvoices ? tInv('cancelDesc') : t('cancelPaymentDesc')}
        loading={cancelInvoice.isPending}
        errorMessage={cancelInvoiceError}
        testId="cancel-invoice-dialog"
        onConfirm={async (reason) => {
          if (!cancelInvoiceTarget) return;
          setCancelInvoiceError(null);
          try {
            const updated = await cancelInvoice.mutateAsync({
              id: cancelInvoiceTarget.id,
              input: { reason },
            });
            toast({
              title: showInvoices
                ? tInv('cancelSuccess', { code: updated.code })
                : t('cancelPaymentSuccess', { code: updated.code }),
              variant: 'success',
            });
            setCancelInvoiceTarget(null);
          } catch (err) {
            setCancelInvoiceError(
              formatApiErrorMessage(err, tErrors, { context: 'finance', locale }),
            );
          }
        }}
      />

      {/* Print Previews */}
      {showInvoices ? (
        <InvoicePrintDialog
          open={Boolean(printInvoiceTarget)}
          onOpenChange={(open) => !open && setPrintInvoiceTarget(null)}
          invoiceId={printInvoiceTarget?.id ?? null}
          fallbackInvoice={printInvoiceTarget}
          catalog={catalog}
          reservation={reservation}
        />
      ) : null}

      <DepositPrintDialog
        open={Boolean(printDepositTarget)}
        onOpenChange={(open) => !open && setPrintDepositTarget(null)}
        deposit={printDepositTarget}
        reservationCode={reservation.code}
        catalog={catalog}
      />
    </div>
  );
}
