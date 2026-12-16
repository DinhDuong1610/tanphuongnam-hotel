'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type { RoomClass } from '@tpn/contracts';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  DataTable,
  type DataTableColumn,
  EmptyState,
  PageHeader,
  Skeleton,
  formatVnd,
} from '@tpn/ui';
import { ArrowLeft, BedDouble, Construction } from 'lucide-react';
import { useCatalog } from '@/lib/api';

export interface UnderDevelopmentViewProps {
  pageKey:
    | 'frontdesk'
    | 'housekeeping'
    | 'newIndividual'
    | 'newGroup'
    | 'reservations'
    | 'reservationDetail'
    | 'folio'
    | 'availability'
    | 'checkIn'
    | 'checkOut'
    | 'rates'
    | 'invoices'
    | 'deposits'
    | 'vouchers'
    | 'residence'
    | 'reports';
  groupKey: 'hotel' | 'reservations' | 'payments' | 'residence' | 'reports';
  milestone: 'M1' | 'M2' | 'M3';
  routePath: string;
  showCatalogPreview?: boolean;
}

export function UnderDevelopmentView({
  pageKey,
  groupKey,
  milestone,
  routePath,
  showCatalogPreview = false,
}: UnderDevelopmentViewProps) {
  const t = useTranslations();
  const catalogQuery = useCatalog({ enabled: showCatalogPreview });

  const breadcrumbs =
    groupKey === 'residence' || groupKey === 'reports'
      ? [{ label: t('common.home'), href: '/frontdesk' }, { label: t(`pages.${pageKey}.title`) }]
      : [
          { label: t('common.home'), href: '/frontdesk' },
          { label: t(`nav.groups.${groupKey}`) },
          { label: t(`pages.${pageKey}.title`) },
        ];

  const columns: readonly DataTableColumn<RoomClass>[] = [
    {
      id: 'code',
      header: t('common.colCode'),
      accessorKey: 'code',
      cell: (row) => <span className="font-[var(--font-mono)] font-semibold">{row.code}</span>,
    },
    {
      id: 'name',
      header: t('common.colName'),
      accessorKey: 'name',
      cell: (row) => row.name,
    },
    {
      id: 'rackRateVnd',
      header: t('common.colRackRateVnd'),
      align: 'right',
      accessorKey: 'rackRateVnd',
      cell: (row) => (
        <span className="font-[var(--font-mono)] tabular-nums font-medium">
          {formatVnd(row.rackRateVnd)} ₫
        </span>
      ),
    },
    {
      id: 'rackRateUsd',
      header: t('common.colRackRateUsd'),
      align: 'right',
      accessorKey: 'rackRateUsd',
      cell: (row) => (
        <span className="font-[var(--font-mono)] tabular-nums text-[var(--color-text-muted)]">
          ${row.rackRateUsd}
        </span>
      ),
    },
    {
      id: 'stdPersons',
      header: t('common.colStdPersons'),
      align: 'center',
      accessorKey: 'stdPersons',
      cell: (row) => row.stdPersons,
    },
  ];

  const catalog = catalogQuery.data;
  const visibleRooms = catalog ? catalog.rooms.filter((r) => !r.hidden) : [];
  const realRoomsCount = visibleRooms.filter((r) => !r.isVirtual).length;
  const virtualRoomsCount = visibleRooms.filter((r) => r.isVirtual).length;

  return (
    <div className="flex flex-col">
      <PageHeader
        breadcrumbs={breadcrumbs}
        title={t(`pages.${pageKey}.title`)}
        description={t(`pages.${pageKey}.description`)}
        badge={
          <Badge variant="warning" className="gap-1">
            <Construction className="h-3 w-3" aria-hidden="true" />
            <span>{t('common.inDevelopmentBadge')}</span>
          </Badge>
        }
        actions={
          routePath !== '/frontdesk' ? (
            <Button asChild variant="outline" size="sm">
              <Link href="/frontdesk">
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('common.backToFrontdesk')}</span>
              </Link>
            </Button>
          ) : undefined
        }
      />

      <div className="mx-auto w-full max-w-[1600px] space-y-4 p-4 sm:p-5">
        <Card>
          <CardContent className="py-8">
            <EmptyState
              icon={<Construction className="h-6 w-6 text-[var(--color-warning-600)]" />}
              title={t('pages.placeholderTitle')}
              description={t('pages.placeholderHint')}
              action={
                <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-[var(--color-text-muted)]">
                  <Badge variant="outline">
                    {t('common.milestoneLabel')}: {milestone}
                  </Badge>
                  <Badge variant="outline" className="font-[var(--font-mono)]">
                    {t('common.routeLabel')}: {routePath}
                  </Badge>
                </div>
              }
            />
          </CardContent>
        </Card>

        {showCatalogPreview ? (
          <Card>
            <CardHeader>
              <div>
                <CardTitle className="flex items-center gap-2">
                  <BedDouble className="h-4 w-4 text-[var(--color-brand)]" aria-hidden="true" />
                  <span>{t('common.catalogSummaryTitle')}</span>
                </CardTitle>
                <CardDescription>{t('common.catalogSummaryDesc')}</CardDescription>
              </div>
              {catalog ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="info">
                    {t('common.catalogRoomClassesCount', { count: catalog.roomClasses.length })}
                  </Badge>
                  <Badge variant="default">
                    {t('common.catalogRoomsCount', {
                      count: visibleRooms.length,
                      realCount: realRoomsCount,
                      virtualCount: virtualRoomsCount,
                    })}
                  </Badge>
                  <Badge variant="default">
                    {t('common.catalogCompaniesCount', { count: catalog.companies.length })}
                  </Badge>
                  <Badge variant="default">
                    {t('common.catalogPaymentMethodsCount', {
                      count: catalog.paymentMethods.length,
                    })}
                  </Badge>
                </div>
              ) : null}
            </CardHeader>
            <CardContent>
              {catalogQuery.isPending ? (
                <div className="space-y-2">
                  <Skeleton className="h-8 w-full" />
                  <Skeleton className="h-8 w-full" />
                  <Skeleton className="h-8 w-full" />
                </div>
              ) : catalog ? (
                <DataTable
                  dense
                  data={catalog.roomClasses}
                  columns={columns}
                  getRowId={(row) => row.id}
                />
              ) : null}
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
