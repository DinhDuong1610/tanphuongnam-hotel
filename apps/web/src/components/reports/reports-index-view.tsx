'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type { ReportName } from '@tpn/contracts';
import { Badge, Card, CardContent, CardDescription, CardHeader, PageHeader } from '@tpn/ui';
import {
  ArrowRight,
  BarChart3,
  BedDouble,
  Building2,
  CalendarDays,
  ClipboardList,
  Coins,
  FileSpreadsheet,
  TrendingUp,
  Users,
} from 'lucide-react';
import type { ComponentType } from 'react';
import { REPORT_REGISTRY } from './report-registry';

const REPORT_ICONS: Record<ReportName, ComponentType<{ className?: string }>> = {
  cashier: Coins,
  'room-status-daily': BedDouble,
  'monthly-bookings-by-company': CalendarDays,
  'front-desk-room-revenue': FileSpreadsheet,
  'daily-revenue': TrendingUp,
  'stay-list': ClipboardList,
  'guests-in-house': Users,
  occupancy: BarChart3,
  'company-debt': Building2,
};

export function ReportsIndexView() {
  const t = useTranslations('reports');
  const tPages = useTranslations('pages.reports');
  const tCommon = useTranslations('common');

  return (
    <div className="flex flex-col">
      <PageHeader
        breadcrumbs={[
          { label: tCommon('home'), href: '/frontdesk' },
          { label: t('breadcrumbLabel') },
        ]}
        title={tPages('title')}
        description={tPages('description')}
        badge={
          <Badge variant="brand" size="md">
            {t('index.countBadge', { count: REPORT_REGISTRY.length })}
          </Badge>
        }
      />

      <div className="mx-auto w-full max-w-[1600px] space-y-6 p-4 sm:p-5">
        <div
          data-testid="reports-index-grid"
          className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3"
        >
          {REPORT_REGISTRY.map((meta, index) => {
            const Icon = REPORT_ICONS[meta.slug];
            const titleId = `report-card-title-${meta.slug}`;
            const descId = `report-card-desc-${meta.slug}`;
            return (
              <Card
                key={meta.slug}
                className="relative flex h-full flex-col justify-between transition-all hover:border-[var(--color-brand)] hover:shadow-[var(--shadow-md)] focus-within:ring-2 focus-within:ring-[var(--color-focus-ring)]"
              >
                <CardHeader className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-brand-50)] text-[var(--color-brand-700)]">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      <Badge variant="outline" size="sm">
                        {t(`filterBadges.${meta.filterKind}`)}
                      </Badge>
                      {meta.isNew ? (
                        <Badge variant="info" size="sm">
                          {t('index.newBadge')}
                        </Badge>
                      ) : null}
                      {meta.needsConfirmation ? (
                        <Badge variant="warning" size="sm">
                          {t('index.confirmBadge')}
                        </Badge>
                      ) : null}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div
                      id={titleId}
                      className="flex items-center gap-2 text-base font-semibold leading-snug tracking-tight text-[var(--color-text)]"
                    >
                      <span className="font-[var(--font-mono)] text-xs font-bold text-[var(--color-text-muted)]">
                        #{index + 1}
                      </span>
                      <span>{t(`items.${meta.slug}.title`)}</span>
                    </div>
                    <CardDescription id={descId} className="text-xs leading-relaxed">
                      {t(`items.${meta.slug}.description`)}
                    </CardDescription>
                  </div>
                </CardHeader>

                <CardContent className="flex items-center justify-between border-t border-[var(--color-border-subtle)] pt-3 text-xs font-semibold text-[var(--color-brand-700)]">
                  <Link
                    href={`/reports/${meta.slug}`}
                    data-testid={`report-card-${meta.slug}`}
                    aria-describedby={`${titleId} ${descId}`}
                    className="inline-flex w-full max-xl:min-h-[44px] items-center justify-between focus-visible:outline-none after:absolute after:inset-0 after:content-['']"
                  >
                    <span>{t('index.openReport')}</span>
                    <ArrowRight
                      className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </Link>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>
    </div>
  );
}
