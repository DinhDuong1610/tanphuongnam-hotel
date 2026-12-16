'use client';

import * as React from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type { CatalogResponse } from '@tpn/contracts';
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
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  EmptyState,
  FormField,
  HousekeepingBadge,
  Select,
  type SelectOption,
  Skeleton,
  addDaysIso,
  formatVnd,
  todayHotelIso,
} from '@tpn/ui';
import { AlertCircle, BedDouble, CalendarPlus, Search } from 'lucide-react';
import { useAppLocale } from '@/i18n/locale-provider';
import { type AvailabilityData, isApiClientError, useAvailability, useCatalog } from '@/lib/api';

type AvailabilityByClassRow = AvailabilityData['byClass'][number];
type AvailabilityFreeRoomRow = AvailabilityData['freeRooms'][number];

export interface AvailabilityPanelProps {
  initialFrom?: string;
  initialTo?: string;
  onNavigate?: () => void;
}

export function AvailabilityPanel({
  initialFrom,
  initialTo,
  onNavigate,
}: AvailabilityPanelProps) {
  const t = useTranslations('reservations.availability');
  const tCommon = useTranslations('common');
  const { locale } = useAppLocale();

  const today = todayHotelIso();
  const [from, setFrom] = React.useState<string>(initialFrom ?? today);
  const [to, setTo] = React.useState<string>(initialTo ?? addDaysIso(today, 1));
  const [roomClassId, setRoomClassId] = React.useState<string>('');
  const [priceTypeId, setPriceTypeId] = React.useState<string>('');
  const [currency, setCurrency] = React.useState<'VND' | 'USD'>('VND');

  const [appliedQuery, setAppliedQuery] = React.useState<{
    from: string;
    to: string;
    roomClassId?: string;
  }>(() => ({
    from: initialFrom ?? today,
    to: initialTo ?? addDaysIso(today, 1),
  }));

  const catalogQuery = useCatalog();
  const catalog: CatalogResponse | undefined = catalogQuery.data;

  const defaultPriceTypeId = React.useMemo(() => {
    if (!catalog) return '';
    return (
      catalog.priceTypes.find((pt) => !pt.isFoc && pt.code === 'CB')?.id ??
      catalog.priceTypes[0]?.id ??
      ''
    );
  }, [catalog]);

  const effectivePriceTypeId = priceTypeId || defaultPriceTypeId;

  const dateInvalid = Boolean(!from || !to || to <= from);

  const availabilityQuery = useAvailability(
    appliedQuery.from,
    appliedQuery.to,
    appliedQuery.roomClassId,
    {
      enabled: Boolean(appliedQuery.from && appliedQuery.to && appliedQuery.to > appliedQuery.from),
    },
  );

  const handleCheck = (e: React.FormEvent) => {
    e.preventDefault();
    if (dateInvalid) return;
    setAppliedQuery({
      from,
      to,
      roomClassId: roomClassId || undefined,
    });
  };

  const selectedPriceType = React.useMemo(
    () => catalog?.priceTypes.find((pt) => pt.id === effectivePriceTypeId) ?? null,
    [catalog?.priceTypes, effectivePriceTypeId],
  );
  const hiddenRoomIds = React.useMemo(
    () =>
      new Set(
        (catalog?.rooms ?? [])
          .filter((room) => room.hidden)
          .map((room) => room.id),
      ),
    [catalog?.rooms],
  );
  const visibleFreeRooms = React.useMemo(
    () =>
      (availabilityQuery.data?.freeRooms ?? []).filter(
        (room) => !hiddenRoomIds.has(room.roomId),
      ),
    [availabilityQuery.data?.freeRooms, hiddenRoomIds],
  );
  const isFoc = Boolean(selectedPriceType?.isFoc);
  const usdRate = catalog?.currencies.find((c) => c.code === 'USD')?.rateToVnd ?? 25_000;

  const classColumns = React.useMemo<readonly DataTableColumn<AvailabilityByClassRow>[]>(
    () => [
      {
        id: 'code',
        header: t('colClassCode'),
        accessorKey: 'code',
        cell: (row) => <span className="font-[var(--font-mono)] font-semibold">{row.code}</span>,
      },
      {
        id: 'name',
        header: t('colClassName'),
        accessorKey: 'name',
      },
      {
        id: 'total',
        header: t('colTotalRooms'),
        align: 'center',
        accessorKey: 'total',
      },
      {
        id: 'free',
        header: t('colFreeRooms'),
        align: 'center',
        accessorKey: 'free',
        cell: (row) => (
          <Badge variant={row.free > 0 ? 'success' : 'danger'} className="font-[var(--font-mono)]">
            {row.free}
          </Badge>
        ),
      },
      {
        id: 'rackRate',
        header: t('colRackRate'),
        align: 'right',
        accessorKey: 'rackRateVnd',
        cell: (row) => {
          if (isFoc) {
            return <span className="font-[var(--font-mono)] font-medium">0 ₫ (FOC)</span>;
          }
          if (currency === 'USD') {
            const matchedClass = catalog?.roomClasses.find((rc) => rc.id === row.roomClassId);
            const usdText = matchedClass?.rackRateUsd ?? (row.rackRateVnd / usdRate).toFixed(2);
            return <span className="font-[var(--font-mono)] tabular-nums">${usdText}</span>;
          }
          return (
            <span className="font-[var(--font-mono)] font-medium tabular-nums">
              {formatVnd(row.rackRateVnd)} ₫
            </span>
          );
        },
      },
      {
        id: 'action',
        header: '',
        align: 'right',
        cell: (row) => (
          <Button
            asChild
            size="xs"
            variant="outline"
            disabled={row.free === 0}
            onClick={onNavigate}
          >
            <Link
              href={`/reservations/new?kind=individual&from=${appliedQuery.from}&to=${appliedQuery.to}`}
            >
              {t('bookClassAction')}
            </Link>
          </Button>
        ),
      },
    ],
    [appliedQuery.from, appliedQuery.to, catalog?.roomClasses, currency, isFoc, onNavigate, t, usdRate],
  );

  const roomColumns = React.useMemo<readonly DataTableColumn<AvailabilityFreeRoomRow>[]>(
    () => [
      {
        id: 'number',
        header: t('colRoomNumber'),
        accessorKey: 'number',
        cell: (row) => <span className="font-[var(--font-mono)] font-bold">{row.number}</span>,
      },
      {
        id: 'class',
        header: t('colClassCode'),
        accessorKey: 'roomClassCode',
        cell: (row) => <Badge variant="outline">{row.roomClassCode}</Badge>,
      },
      {
        id: 'floor',
        header: t('colFloor'),
        align: 'center',
        accessorKey: 'floor',
      },
      {
        id: 'hkStatus',
        header: t('colStatus'),
        cell: (row) => {
          const meta = catalog?.rooms.find((r) => r.id === row.roomId);
          return meta ? <HousekeepingBadge status={meta.hkStatus} locale={locale} size="sm" /> : '—';
        },
      },
      {
        id: 'book',
        header: '',
        align: 'right',
        cell: (row) => (
          <Button
            asChild
            size="xs"
            variant="primary"
            onClick={onNavigate}
            data-testid={`book-free-room-${row.number}`}
          >
            <Link
              href={`/reservations/new?kind=individual&roomId=${row.roomId}&from=${appliedQuery.from}&to=${appliedQuery.to}`}
            >
              <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('bookRoomAction')}</span>
            </Link>
          </Button>
        ),
      },
    ],
    [appliedQuery.from, appliedQuery.to, catalog?.rooms, locale, onNavigate, t],
  );

  const roomClassOptions = React.useMemo<SelectOption[]>(
    () => [
      { value: '', label: t('allClasses') },
      ...(catalog?.roomClasses ?? []).map((rc) => ({
        value: rc.id,
        label: `${rc.code} — ${rc.name}`,
      })),
    ],
    [catalog?.roomClasses, t],
  );

  return (
    <div className="space-y-4">
      <form
        onSubmit={handleCheck}
        className="grid grid-cols-1 gap-3 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-muted)] p-3 sm:grid-cols-2 lg:grid-cols-6 lg:items-end"
      >
        <FormField label={t('fromDate')} htmlFor="avail-from-date">
          <DatePicker
            id="avail-from-date"
            value={from}
            onValueChange={(v) => setFrom(v ?? '')}
            locale={locale}
            clearable={false}
          />
        </FormField>

        <FormField
          label={t('toDate')}
          htmlFor="avail-to-date"
          error={dateInvalid ? t('invalidDateError') : undefined}
        >
          <DatePicker
            id="avail-to-date"
            value={to}
            minDate={from ? addDaysIso(from, 1) : undefined}
            onValueChange={(v) => setTo(v ?? '')}
            locale={locale}
            clearable={false}
            error={dateInvalid}
          />
        </FormField>

        <FormField label={t('roomClassFilter')} htmlFor="avail-room-class">
          <Select
            id="avail-room-class"
            options={roomClassOptions}
            value={roomClassId}
            onValueChange={(v) => setRoomClassId(v ?? '')}
          />
        </FormField>

        <FormField label={t('priceTypeLabel')} htmlFor="avail-price-type">
          <Select
            id="avail-price-type"
            options={(catalog?.priceTypes ?? []).map((pt) => ({
              value: pt.id,
              label: pt.name,
            }))}
            value={effectivePriceTypeId || null}
            onValueChange={(v) => setPriceTypeId(v ?? '')}
          />
        </FormField>

        <FormField label={t('currencyLabel')} htmlFor="avail-currency">
          <Select
            id="avail-currency"
            options={[
              { value: 'VND', label: 'VNĐ (VND)' },
              { value: 'USD', label: 'USD' },
            ]}
            value={currency}
            onValueChange={(v) => setCurrency((v as 'VND' | 'USD') ?? 'VND')}
          />
        </FormField>

        <Button
          type="submit"
          variant="primary"
          disabled={dateInvalid}
          loading={availabilityQuery.isFetching}
          leftIcon={<Search className="h-3.5 w-3.5" aria-hidden="true" />}
          data-testid="availability-search-submit"
        >
          {t('searchButton')}
        </Button>
      </form>

      {availabilityQuery.isError ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--color-danger-200)] bg-[var(--color-danger-50)] px-3 py-2 text-[var(--text-sm)] text-[var(--color-danger-700)]"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {isApiClientError(availabilityQuery.error)
                ? availabilityQuery.error.message
                : tCommon('retry')}
            </span>
          </span>
          <Button type="button" size="xs" variant="outline" onClick={() => void availabilityQuery.refetch()}>
            {tCommon('retry')}
          </Button>
        </div>
      ) : null}

      {availabilityQuery.isLoading ? (
        <div className="space-y-2">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : availabilityQuery.data ? (
        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-[var(--text-md)]">
                <BedDouble className="h-4 w-4 text-[var(--color-brand)]" aria-hidden="true" />
                <span>{t('summaryTitle')}</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <DataTable
                dense
                data={availabilityQuery.data.byClass}
                columns={classColumns}
                getRowId={(row) => row.roomClassId}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-[var(--text-md)]">
                {t('freeRoomsTitle', { count: visibleFreeRooms.length })}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {visibleFreeRooms.length === 0 ? (
                <EmptyState
                  icon={<BedDouble className="h-5 w-5" />}
                  title={t('emptyRooms')}
                />
              ) : (
                <DataTable
                  dense
                  maxHeight={320}
                  stickyHeader
                  data={visibleFreeRooms}
                  columns={roomColumns}
                  getRowId={(row) => row.roomId}
                />
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}

export interface AvailabilityDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function AvailabilityDialog({ open, onOpenChange }: AvailabilityDialogProps) {
  const t = useTranslations('reservations.availability');
  const tCommon = useTranslations('common');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="xl" closeLabel={tCommon('close')} data-testid="availability-dialog">
        <DialogHeader>
          <DialogTitle>{t('dialogTitle')}</DialogTitle>
          <DialogDescription>{t('dialogDescription')}</DialogDescription>
        </DialogHeader>
        <DialogBody>
          <AvailabilityPanel onNavigate={() => onOpenChange(false)} />
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
