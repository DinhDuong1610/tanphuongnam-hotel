'use client';

import * as React from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  DataTable,
  type DataTableColumn,
  DatePicker,
  FormField,
  Input,
  PageHeader,
  Select,
  cn,
  formatDisplayDate,
  formatVnd,
  todayHotelIso,
  toast,
} from '@tpn/ui';
import {
  AlertTriangle,
  CreditCard,
  ExternalLink,
  LogOut,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
} from 'lucide-react';
import { useAppLocale } from '@/i18n/locale-provider';
import {
  useBulkCheckOuts,
  useBulkRestoreCheckIns,
  useCheckOutRoom,
  useReservationsSearch,
  useRestoreCheckInRoom,
  useRevertCheckInRoom,
  useStayRoomsFeed,
} from '@/lib/api';
import { getRoomStatusBadgeVariant } from '@/components/reservations/reservation-detail-helpers';
import { StayErrorBanner } from './stay-error-banner';
import {
  type EnrichedStayRow,
  STICKY_ACTION_CELL_CLASS,
  STICKY_ACTION_HEADER_CLASS,
  type StayErrorBannerModel,
  buildCheckedOutStayRows,
  buildStayErrorModel,
  buildStayRoomRows,
  extractStayHotelDate,
  isSameHotelDay,
  normalizeFilterText,
} from './stay-helpers';
import {
  StayRestoreConfirmDialog,
  type StayRestoreMode,
} from './stay-restore-confirm-dialog';

type CheckOutViewMode = 'inHouse' | 'dueToday' | 'checkedOut';

interface CheckOutFilters {
  mode: CheckOutViewMode;
  departureDate: string;
  roomQuery: string;
  guestQuery: string;
  groupQuery: string;
}

interface CompletedOverpaidNotice {
  reservationId: string;
  roomLabel: string;
  code: string;
  refundVnd: number;
}

export function CheckOutListView() {
  const t = useTranslations('stays');
  const tPages = useTranslations('pages.checkOut');
  const tNav = useTranslations('nav.items');
  const tDetail = useTranslations('reservations.detail');
  const tErrors = useTranslations('apiErrors');
  const tCommon = useTranslations('common');
  const { locale } = useAppLocale();

  const [todayIso] = React.useState(() => todayHotelIso());
  const [draft, setDraft] = React.useState<CheckOutFilters>({
    mode: 'inHouse',
    departureDate: '',
    roomQuery: '',
    guestQuery: '',
    groupQuery: '',
  });
  const [applied, setApplied] = React.useState<CheckOutFilters>(draft);
  const [selectedIds, setSelectedIds] = React.useState<string[]>([]);
  const [errorBanner, setErrorBanner] = React.useState<StayErrorBannerModel | null>(null);
  const [completedOverpaidNotices, setCompletedOverpaidNotices] = React.useState<
    CompletedOverpaidNotice[]
  >([]);

  const [restoreDialog, setRestoreDialog] = React.useState<{
    mode: StayRestoreMode;
    row?: EnrichedStayRow;
    bulkIds?: string[];
  } | null>(null);

  const staysFeedQuery = useStayRoomsFeed(
    {
      mode: applied.mode === 'dueToday' ? 'departures' : 'in-house',
      date: applied.departureDate || todayIso,
    },
    { enabled: applied.mode !== 'checkedOut' },
  );
  const checkedOutSearchQuery = useReservationsSearch(
    {
      state: ['CHECKED_OUT'],
      departureFrom: applied.departureDate || undefined,
      departureTo: applied.departureDate || undefined,
      guestName: applied.guestQuery || undefined,
      page: 1,
      pageSize: 50,
    },
    { enabled: applied.mode === 'checkedOut' },
  );
  const feedQuery = applied.mode === 'checkedOut' ? checkedOutSearchQuery : staysFeedQuery;

  const checkOutMutation = useCheckOutRoom();
  const bulkCheckOutsMutation = useBulkCheckOuts();
  const restoreCheckInMutation = useRestoreCheckInRoom(restoreDialog?.row?.reservationId);
  const revertCheckInMutation = useRevertCheckInRoom(restoreDialog?.row?.reservationId);
  const bulkRestoreMutation = useBulkRestoreCheckIns();

  const allRows = React.useMemo(
    () =>
      applied.mode === 'checkedOut'
        ? buildCheckedOutStayRows(checkedOutSearchQuery.data)
        : buildStayRoomRows(staysFeedQuery.data),
    [applied.mode, checkedOutSearchQuery.data, staysFeedQuery.data],
  );

  const filteredRows = React.useMemo(() => {
    const roomNeedle = normalizeFilterText(applied.roomQuery);
    const guestNeedle = normalizeFilterText(applied.guestQuery);
    const groupNeedle = normalizeFilterText(applied.groupQuery);

    return allRows.filter((row) => {
      if (applied.mode === 'inHouse') {
        if (row.status !== 'IN_HOUSE') return false;
        if (
          applied.departureDate &&
          extractStayHotelDate(row.departureAt) !== applied.departureDate
        ) {
          return false;
        }
      } else if (applied.mode === 'dueToday') {
        const targetDate = applied.departureDate || todayIso;
        if (row.status !== 'IN_HOUSE' || extractStayHotelDate(row.departureAt) !== targetDate) {
          return false;
        }
      } else if (row.status !== 'CHECKED_OUT') {
        return false;
      }

      if (roomNeedle) {
        const roomHaystack = normalizeFilterText(`${row.roomNumber ?? ''} ${row.roomClassCode}`);
        if (!roomHaystack.includes(roomNeedle)) return false;
      }

      if (guestNeedle) {
        const guestHaystack = normalizeFilterText(row.guestName ?? '');
        if (!guestHaystack.includes(guestNeedle)) return false;
      }

      if (groupNeedle) {
        const groupHaystack = normalizeFilterText(
          `${row.code} ${row.groupCode ?? ''} ${row.groupName ?? ''}`,
        );
        if (!groupHaystack.includes(groupNeedle)) return false;
      }

      return true;
    });
  }, [allRows, applied, todayIso]);

  const rowById = React.useMemo(
    () => new Map(filteredRows.map((r) => [r.reservationRoomId, r])),
    [filteredRows],
  );

  const activeSelectedIds = React.useMemo(
    () => selectedIds.filter((id) => rowById.has(id)),
    [rowById, selectedIds],
  );

  const totalRemainingVnd = React.useMemo(() => {
    let sum = BigInt(0);
    for (const row of filteredRows) {
      // Only amounts still owed; refunds due (negative balances) are shown separately.
      if (row.status === 'IN_HOUSE' && row.remainingVnd > 0) {
        sum += BigInt(row.remainingVnd);
      }
    }
    return Number(sum);
  }, [filteredRows]);

  const overpaidRows = React.useMemo(
    () =>
      applied.mode === 'checkedOut'
        ? []
        : filteredRows.filter((row) => row.status === 'IN_HOUSE' && row.remainingVnd < 0),
    [applied.mode, filteredRows],
  );

  const handleSingleCheckOut = React.useCallback(
    async (row: EnrichedStayRow) => {
      setErrorBanner(null);
      setCompletedOverpaidNotices([]);
      try {
        await checkOutMutation.mutateAsync(row.reservationRoomId);
        setSelectedIds((prev) => prev.filter((id) => id !== row.reservationRoomId));
        const roomLabel = row.roomNumber ?? row.roomClassCode;
        if (row.remainingVnd < 0) {
          const refundVnd = Math.abs(row.remainingVnd);
          setCompletedOverpaidNotices([
            {
              reservationId: row.reservationId,
              roomLabel,
              code: row.code,
              refundVnd,
            },
          ]);
          toast({
            title: t('checkOut.overpaymentCompletedAlert', {
              room: roomLabel,
              code: row.code,
              amount: `${formatVnd(refundVnd)} ₫`,
            }),
            variant: 'warning',
          });
        } else {
          toast({
            title: t('checkOut.singleSuccess', { room: roomLabel }),
            variant: 'success',
          });
        }
      } catch (err) {
        const model = buildStayErrorModel({
          error: err,
          tErrors,
          context: 'stay',
          locale,
          fallbackReservationId: row.reservationId,
          fallbackReservationRoomId: row.reservationRoomId,
          fallbackRoomLabel: row.roomNumber ?? row.roomClassCode,
          fallbackReservationCode: row.code,
          rowsLookup: allRows,
        });
        setErrorBanner(model);
        toast({ title: model.message, variant: 'danger' });
      }
    },
    [allRows, checkOutMutation, locale, t, tErrors],
  );

  const handleBulkCheckOut = async () => {
    if (activeSelectedIds.length === 0) return;
    setErrorBanner(null);
    setCompletedOverpaidNotices([]);
    const overpaidSelected = activeSelectedIds
      .map((id) => rowById.get(id))
      .filter((r): r is EnrichedStayRow => Boolean(r && r.remainingVnd < 0));
    try {
      const res = await bulkCheckOutsMutation.mutateAsync({
        reservationRoomIds: activeSelectedIds,
      });
      setSelectedIds([]);
      if (overpaidSelected.length > 0) {
        const notices = overpaidSelected.map((r) => ({
          reservationId: r.reservationId,
          roomLabel: r.roomNumber ?? r.roomClassCode,
          code: r.code,
          refundVnd: Math.abs(r.remainingVnd),
        }));
        setCompletedOverpaidNotices(notices);
        toast({
          title: t('checkOut.overpaymentCompletedAlert', {
            room: notices.map((n) => n.roomLabel).join(', '),
            code: notices.map((n) => n.code).join(', '),
            amount: `${formatVnd(notices.reduce((sum, n) => sum + n.refundVnd, 0))} ₫`,
          }),
          variant: 'warning',
        });
      } else {
        toast({
          title: t('checkOut.bulkSuccess', { count: res.items.length }),
          variant: 'success',
        });
      }
    } catch (err) {
      const model = buildStayErrorModel({
        error: err,
        tErrors,
        context: 'stay',
        locale,
        rowsLookup: allRows,
      });
      setErrorBanner(model);
      toast({ title: model.message, variant: 'danger' });
    }
  };

  const handleConfirmRestore = async () => {
    if (!restoreDialog) return;
    setErrorBanner(null);
    try {
      if (restoreDialog.mode === 'restore' && restoreDialog.row) {
        const target = restoreDialog.row;
        await restoreCheckInMutation.mutateAsync(target.reservationRoomId);
        toast({
          title: t('checkOut.restoreSuccess', {
            room: target.roomNumber ?? target.roomClassCode,
          }),
          variant: 'success',
        });
      } else if (restoreDialog.mode === 'revert' && restoreDialog.row) {
        const target = restoreDialog.row;
        await revertCheckInMutation.mutateAsync(target.reservationRoomId);
        toast({
          title: t('checkIn.revertSuccess', {
            room: target.roomNumber ?? target.roomClassCode,
          }),
          variant: 'success',
        });
      } else if (restoreDialog.mode === 'bulk-restore' && restoreDialog.bulkIds) {
        const res = await bulkRestoreMutation.mutateAsync({
          reservationRoomIds: restoreDialog.bulkIds,
        });
        setSelectedIds([]);
        toast({
          title: t('checkOut.bulkRestoreSuccess', { count: res.items.length }),
          variant: 'success',
        });
      }
      setRestoreDialog(null);
    } catch (err) {
      const model = buildStayErrorModel({
        error: err,
        tErrors,
        context: 'stay',
        locale,
        fallbackReservationId: restoreDialog.row?.reservationId,
        fallbackReservationRoomId: restoreDialog.row?.reservationRoomId,
        rowsLookup: allRows,
      });
      setRestoreDialog(null);
      setErrorBanner(model);
      toast({ title: model.message, variant: 'danger' });
    }
  };

  const handleApplyFilters = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorBanner(null);
    setCompletedOverpaidNotices([]);
    setSelectedIds([]);
    setApplied({ ...draft });
  };

  const handleResetFilters = () => {
    const clean: CheckOutFilters = {
      mode: 'inHouse',
      departureDate: '',
      roomQuery: '',
      guestQuery: '',
      groupQuery: '',
    };
    setDraft(clean);
    setApplied(clean);
    setSelectedIds([]);
    setErrorBanner(null);
    setCompletedOverpaidNotices([]);
  };

  const columns = React.useMemo<readonly DataTableColumn<EnrichedStayRow>[]>(
    () =>
      (
        [
          {
            id: 'index',
            header: t('columns.index'),
            align: 'center',
            cell: (_row, idx) => (
              <span className="font-[var(--font-mono)] text-xs text-[var(--color-text-muted)]">
                {idx + 1}
              </span>
            ),
          },
          {
            id: 'code',
            header: t('columns.code'),
            accessorKey: 'code',
            cell: (row) => (
              <Link
                href={`/reservations/${row.reservationId}`}
                className="inline-flex max-xl:min-h-[44px] max-xl:min-w-[44px] items-center font-[var(--font-mono)] font-bold text-[var(--color-brand-700)] hover:underline"
              >
                {row.code}
              </Link>
            ),
          },
          {
            id: 'group',
            header: t('columns.group'),
            cell: (row) =>
              row.groupName || row.groupCode ? (
                <div
                  className="max-w-[95px] truncate text-xs"
                  title={row.groupName ?? row.groupCode ?? undefined}
                >
                  {row.groupName ? <div className="font-medium truncate">{row.groupName}</div> : null}
                  {row.groupCode ? (
                    <div className="font-[var(--font-mono)] text-[var(--color-text-muted)]">
                      {row.groupCode}
                    </div>
                  ) : null}
                </div>
              ) : (
                <span className="text-xs text-[var(--color-text-muted)]">—</span>
              ),
          },
          {
            id: 'room',
            header: t('columns.room'),
            cell: (row) => (
              <div className="flex items-center gap-1 whitespace-nowrap">
                {row.roomNumber ? (
                  <Badge variant="success" size="sm" className="font-[var(--font-mono)]">
                    {row.roomNumber}
                  </Badge>
                ) : (
                  <Badge variant="warning" size="sm">
                    {t('common.noRoomAssigned')}
                  </Badge>
                )}
                <Badge variant="outline" size="sm" className="font-[var(--font-mono)]">
                  {row.roomClassCode}
                </Badge>
              </div>
            ),
          },
          {
            id: 'arrival',
            header: t('columns.arrival'),
            cell: (row) => (
              <span className="font-[var(--font-mono)] text-xs whitespace-nowrap tabular-nums">
                {formatDisplayDate(row.arrivalAt)}
              </span>
            ),
          },
          {
            id: 'departure',
            header: t('columns.departure'),
            cell: (row) => (
              <span className="font-[var(--font-mono)] text-xs whitespace-nowrap tabular-nums">
                {formatDisplayDate(row.departureAt)}
              </span>
            ),
          },
          {
            id: 'nights',
            header: t('columns.nights'),
            align: 'center',
            accessorKey: 'nights',
          },
          {
            id: 'guest',
            header: t('columns.guest'),
            cell: (row) =>
              row.guestName ? (
                <span className="block max-w-[115px] truncate" title={row.guestName}>
                  {row.guestName}
                </span>
              ) : (
                <span className="text-[var(--color-text-muted)]">—</span>
              ),
          },
          {
            id: 'company',
            header: t('columns.company'),
            cell: (row) =>
              row.companyName ? (
                <span className="block max-w-[95px] truncate" title={row.companyName}>
                  {row.companyName}
                </span>
              ) : (
                <span className="text-[var(--color-text-muted)]">—</span>
              ),
          },
          {
            id: 'totalVnd',
            header: t('columns.totalVnd'),
            align: 'right',
            cell: (row) => (
              <span className="font-[var(--font-mono)] text-xs whitespace-nowrap tabular-nums">
                {formatVnd(row.totalVnd)} ₫
              </span>
            ),
          },
          {
            id: 'depositVnd',
            header: t('columns.depositVnd'),
            align: 'right',
            cell: (row) => (
              <span className="font-[var(--font-mono)] text-xs whitespace-nowrap tabular-nums">
                {formatVnd(row.depositVnd)} ₫
              </span>
            ),
          },
          {
            id: 'paidVnd',
            header: t('columns.paidVnd'),
            align: 'right',
            cell: (row) => (
              <span className="font-[var(--font-mono)] text-xs whitespace-nowrap tabular-nums">
                {formatVnd(row.paidVnd)} ₫
              </span>
            ),
          },
          {
            id: 'remainingVnd',
            header: t('columns.remainingVnd'),
            align: 'right',
            cell: (row) => (
              <div className="flex flex-col items-end gap-0.5">
                <span
                  data-testid={`checkout-balance-${row.reservationRoomId}`}
                  className={cn(
                    'font-[var(--font-mono)] text-xs font-bold whitespace-nowrap tabular-nums',
                    row.remainingVnd > 0
                      ? 'text-[var(--color-danger-700)]'
                      : row.remainingVnd < 0
                        ? 'text-[var(--color-warning-700)]'
                        : 'text-[var(--color-success-700)]',
                  )}
                >
                  {formatVnd(row.remainingVnd)} ₫
                </span>
                {row.remainingVnd < 0 ? (
                  <span
                    data-testid={`checkout-overpaid-hint-${row.reservationRoomId}`}
                    className="text-[11px] font-medium whitespace-nowrap text-[var(--color-warning-700)]"
                  >
                    {t('checkOut.refundDueShort', {
                      amount: `${formatVnd(Math.abs(row.remainingVnd))} ₫`,
                    })}
                  </span>
                ) : null}
              </div>
            ),
          },
          {
            id: 'currency',
            header: t('columns.currency'),
            align: 'center',
            accessorKey: 'currency',
          },
          {
            id: 'status',
            header: t('columns.status'),
            cell: (row) => (
              <Badge variant={getRoomStatusBadgeVariant(row.status)} size="sm" className="whitespace-nowrap">
                {tDetail(`statuses.${row.status}`)}
              </Badge>
            ),
          },
          {
            id: 'actions',
            header: t('columns.actions'),
            align: 'right',
            headerClassName: STICKY_ACTION_HEADER_CLASS,
            cellClassName: STICKY_ACTION_CELL_CLASS,
            cell: (row) => (
              <div className="flex flex-col items-end gap-1 whitespace-nowrap">
                {row.status === 'IN_HOUSE' ? (
                  <>
                    <div className="flex items-center justify-end gap-1">
                      <Button
                        type="button"
                        size="xs"
                        variant="primary"
                        loading={checkOutMutation.isPending}
                        onClick={() => void handleSingleCheckOut(row)}
                        leftIcon={<LogOut className="h-3 w-3" aria-hidden="true" />}
                        data-testid={`checkout-row-btn-${row.reservationRoomId}`}
                      >
                        {t('checkOut.checkOutOne')}
                      </Button>
                      <Button
                        asChild
                        size="xs"
                        variant="outline"
                        data-testid={`checkout-pay-btn-${row.reservationRoomId}`}
                      >
                        <Link href={`/payments/${row.reservationId}`}>
                          <CreditCard className="h-3 w-3" aria-hidden="true" />
                          <span>{t('checkOut.payNow')}</span>
                        </Link>
                      </Button>
                    </div>
                    <div className="flex items-center justify-end gap-1">
                      {isSameHotelDay(row.arrivalAt, todayIso) ? (
                        <Button
                          type="button"
                          size="xs"
                          variant="ghost"
                          onClick={() => setRestoreDialog({ mode: 'revert', row })}
                          leftIcon={<RotateCcw className="h-3 w-3" aria-hidden="true" />}
                          data-testid={`checkout-revert-checkin-${row.reservationRoomId}`}
                        >
                          {t('checkIn.revertOne')}
                        </Button>
                      ) : null}
                      <Button asChild size="xs" variant="ghost">
                        <Link href={`/reservations/${row.reservationId}?tab=stay`}>
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          <span>{t('common.goToDetail')}</span>
                        </Link>
                      </Button>
                    </div>
                  </>
                ) : (
                  <div className="flex items-center justify-end gap-1">
                    {row.status === 'CHECKED_OUT' ? (
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        onClick={() => setRestoreDialog({ mode: 'restore', row })}
                        leftIcon={<RotateCcw className="h-3 w-3" aria-hidden="true" />}
                        data-testid={`restore-checkin-row-btn-${row.reservationRoomId}`}
                      >
                        {t('checkOut.restoreOne')}
                      </Button>
                    ) : null}
                    <Button asChild size="xs" variant="ghost">
                      <Link href={`/reservations/${row.reservationId}?tab=stay`}>
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        <span>{t('common.goToDetail')}</span>
                      </Link>
                    </Button>
                  </div>
                )}
              </div>
            ),
          },
        ] satisfies DataTableColumn<EnrichedStayRow>[]
      ).map((col) =>
        col.id === 'actions'
          ? col
          : {
              ...col,
              headerClassName: 'px-1.5',
              cellClassName: 'px-1.5',
            },
      ),
    [checkOutMutation.isPending, handleSingleCheckOut, t, tDetail, todayIso],
  );

  return (
    <div className="flex flex-col">
      <PageHeader
        title={tPages('title')}
        description={tPages('description')}
        breadcrumbs={[
          { label: tCommon('home'), href: '/frontdesk' },
          { label: tNav('checkOut') },
        ]}
        badge={
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="brand" data-testid="checkout-count-badge">
              {t('checkOut.summaryCount', { count: filteredRows.length })}
            </Badge>
            {applied.mode !== 'checkedOut' ? (
              <Badge variant={totalRemainingVnd !== 0 ? 'warning' : 'success'}>
                {t('checkOut.totalBalanceBadge', { amount: formatVnd(totalRemainingVnd) })}
              </Badge>
            ) : null}
          </div>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            {applied.mode !== 'checkedOut' && activeSelectedIds.length > 0 ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                loading={bulkCheckOutsMutation.isPending}
                onClick={() => void handleBulkCheckOut()}
                leftIcon={<LogOut className="h-3.5 w-3.5" aria-hidden="true" />}
                data-testid="bulk-checkout-submit"
              >
                {t('checkOut.checkOutSelected', { count: activeSelectedIds.length })}
              </Button>
            ) : null}
            {applied.mode === 'checkedOut' && activeSelectedIds.length > 0 ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                loading={bulkRestoreMutation.isPending}
                onClick={() =>
                  setRestoreDialog({ mode: 'bulk-restore', bulkIds: activeSelectedIds })
                }
                leftIcon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
                data-testid="bulk-restore-submit"
              >
                {t('checkOut.restoreSelected', { count: activeSelectedIds.length })}
              </Button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => window.print()}
              leftIcon={<Printer className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              {t('common.printList')}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void feedQuery.refetch()}
              leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              {t('common.refresh')}
            </Button>
          </div>
        }
      />

      <div className="mx-auto w-full max-w-[1600px] space-y-4 px-4 py-4 sm:px-5">
        <Card className="print:hidden">
          <CardHeader className="pb-2">
            <CardTitle className="text-[var(--text-md)]">{t('checkOut.applyFilter')}</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleApplyFilters} className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <FormField label={t('checkOut.modeLabel')} htmlFor="co-mode">
                  <Select
                    id="co-mode"
                    value={draft.mode}
                    onValueChange={(val) => {
                      const nextMode = (val ?? 'inHouse') as CheckOutViewMode;
                      const nextDepDate =
                        nextMode === 'dueToday' && !draft.departureDate
                          ? todayIso
                          : draft.departureDate;
                      const next = { ...draft, mode: nextMode, departureDate: nextDepDate };
                      setDraft(next);
                      setApplied(next);
                      setSelectedIds([]);
                      setErrorBanner(null);
                      setCompletedOverpaidNotices([]);
                    }}
                    options={[
                      { value: 'inHouse', label: t('checkOut.modeInHouse') },
                      { value: 'dueToday', label: t('checkOut.modeDueToday') },
                      { value: 'checkedOut', label: t('checkOut.modeCheckedOut') },
                    ]}
                  />
                </FormField>

                <FormField label={t('checkOut.departureDate')} htmlFor="co-departure-date">
                  <div className="flex items-center gap-1.5">
                    <DatePicker
                      id="co-departure-date"
                      value={draft.departureDate || null}
                      onValueChange={(v) => setDraft((p) => ({ ...p, departureDate: v ?? '' }))}
                      locale={locale}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setDraft((p) => ({ ...p, departureDate: todayIso }))}
                    >
                      {t('checkOut.todayBtn')}
                    </Button>
                  </div>
                </FormField>

                <FormField label={t('checkOut.roomFilter')} htmlFor="co-room-filter">
                  <Input
                    id="co-room-filter"
                    data-testid="checkout-room-filter"
                    value={draft.roomQuery}
                    onChange={(e) => setDraft((p) => ({ ...p, roomQuery: e.target.value }))}
                    placeholder={t('checkOut.roomPlaceholder')}
                  />
                </FormField>

                <FormField label={t('checkOut.guestFilter')} htmlFor="co-guest-filter">
                  <Input
                    id="co-guest-filter"
                    data-testid="checkout-guest-filter"
                    value={draft.guestQuery}
                    onChange={(e) => setDraft((p) => ({ ...p, guestQuery: e.target.value }))}
                    placeholder={t('checkOut.guestPlaceholder')}
                  />
                </FormField>

                <FormField label={t('checkOut.groupFilter')} htmlFor="co-group-filter">
                  <Input
                    id="co-group-filter"
                    data-testid="checkout-group-filter"
                    value={draft.groupQuery}
                    onChange={(e) => setDraft((p) => ({ ...p, groupQuery: e.target.value }))}
                    placeholder={t('checkOut.groupPlaceholder')}
                  />
                </FormField>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--color-border-subtle)] pt-3">
                <div className="flex flex-wrap items-center gap-2">
                  {activeSelectedIds.length > 0 ? (
                    <Badge variant="brand" data-testid="checkout-selected-badge">
                      {t('common.selectedCount', { count: activeSelectedIds.length })}
                    </Badge>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={handleResetFilters}
                    data-testid="checkout-reset-filter"
                  >
                    {t('checkOut.resetFilter')}
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    variant="primary"
                    loading={feedQuery.isFetching}
                    leftIcon={<Search className="h-3.5 w-3.5" aria-hidden="true" />}
                    data-testid="checkout-apply-filter"
                  >
                    {t('checkOut.applyFilter')}
                  </Button>
                </div>
              </div>
            </form>
          </CardContent>
        </Card>

        {errorBanner ? <StayErrorBanner error={errorBanner} testId="checkout-error-banner" /> : null}

        {overpaidRows.length > 0 ? (
          <div
            role="alert"
            data-testid="checkout-overpayment-warning"
            className="space-y-2 rounded-[var(--radius-md)] border border-[var(--color-warning-200)] bg-[var(--color-warning-50)] p-3 text-[var(--text-sm)] text-[var(--color-warning-700)]"
          >
            <div className="flex items-start gap-2 font-semibold">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div className="space-y-1">
                <div>{t('checkOut.overpaymentBannerTitle')}</div>
                <ul className="space-y-1 text-xs font-medium">
                  {overpaidRows.map((row) => (
                    <li
                      key={row.reservationRoomId}
                      className="flex flex-wrap items-center gap-2"
                    >
                      <span>
                        {t('checkOut.overpaymentBannerItem', {
                          room: row.roomNumber ?? row.roomClassCode,
                          code: row.code,
                          amount: `${formatVnd(Math.abs(row.remainingVnd))} ₫`,
                        })}
                      </span>
                      <Link
                        href={`/payments/${row.reservationId}`}
                        className="font-semibold underline hover:opacity-80"
                      >
                        {t('checkOut.openFolioLink')}
                      </Link>
                    </li>
                  ))}
                </ul>
                <div className="text-xs font-normal">{t('checkOut.overpaymentBannerHint')}</div>
              </div>
            </div>
          </div>
        ) : null}

        {completedOverpaidNotices.length > 0 ? (
          <div
            role="alert"
            data-testid="checkout-overpaid-completed-warning"
            className="space-y-1.5 rounded-[var(--radius-md)] border border-[var(--color-warning-200)] bg-[var(--color-warning-50)] p-3 text-[var(--text-sm)] text-[var(--color-warning-700)]"
          >
            {completedOverpaidNotices.map((notice) => (
              <div
                key={`${notice.reservationId}-${notice.roomLabel}`}
                className="flex flex-wrap items-center justify-between gap-2 font-semibold"
              >
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    {t('checkOut.overpaymentCompletedAlert', {
                      room: notice.roomLabel,
                      code: notice.code,
                      amount: `${formatVnd(notice.refundVnd)} ₫`,
                    })}
                  </span>
                </div>
                <Link
                  href={`/payments/${notice.reservationId}`}
                  className="text-xs underline hover:opacity-80"
                >
                  {t('checkOut.openFolioLink')}
                </Link>
              </div>
            ))}
          </div>
        ) : null}

        <DataTable
          dense
          stickyHeader
          selectable
          selectedRowIds={activeSelectedIds}
          onSelectedRowIdsChange={setSelectedIds}
          loading={feedQuery.isLoading}
          data={filteredRows}
          columns={columns}
          getRowId={(row) => row.reservationRoomId}
          emptyTitle={
            applied.mode === 'checkedOut'
              ? t('checkOut.emptyCheckedOutTitle')
              : t('checkOut.emptyInHouseTitle')
          }
          emptyDescription={
            applied.mode === 'checkedOut'
              ? t('checkOut.emptyCheckedOutDesc')
              : t('checkOut.emptyInHouseDesc')
          }
        />
      </div>

      <StayRestoreConfirmDialog
        open={Boolean(restoreDialog)}
        onOpenChange={(open) => !open && setRestoreDialog(null)}
        mode={restoreDialog?.mode ?? 'restore'}
        roomLabel={restoreDialog?.row?.roomNumber ?? restoreDialog?.row?.roomClassCode}
        reservationCode={restoreDialog?.row?.code}
        count={restoreDialog?.bulkIds?.length ?? 0}
        loading={
          restoreCheckInMutation.isPending ||
          revertCheckInMutation.isPending ||
          bulkRestoreMutation.isPending
        }
        onConfirm={() => void handleConfirmRestore()}
      />
    </div>
  );
}
