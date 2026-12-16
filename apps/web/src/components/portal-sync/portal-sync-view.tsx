'use client';

import * as React from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type { PortalDeclarationRow, PortalKind } from '@tpn/contracts';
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
  type SelectOption,
  Skeleton,
  Spinner,
  cn,
  formatDisplayDate,
  formatDisplayDateTime,
} from '@tpn/ui';
import {
  AlertCircle,
  BookOpen,
  Building2,
  CheckCircle2,
  Clock,
  ExternalLink,
  Info,
  LogIn,
  Puzzle,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useAppLocale } from '@/i18n/locale-provider';
import { isApiClientError, useCatalog, usePortalDeclarations } from '@/lib/api';
import {
  type OneHotelSkipReasonType,
  type PortalSyncController,
  type PortalSyncProgress,
} from '@/lib/portal-sync-engine';
import { ExtensionInstallDialog } from './extension-install-dialog';
import {
  PortalSyncProvider,
  type PortalSyncContextValue,
  useOptionalPortalSync,
} from './portal-sync-provider';

type KindFilterValue = 'ALL' | PortalKind;
type StayStatusFilterValue = 'ALL' | 'IN_HOUSE' | 'CHECKED_OUT';

interface PortalSyncFilterDraft {
  kind: KindFilterValue;
  from: string;
  to: string;
  room: string;
  q: string;
  stayStatus: StayStatusFilterValue;
}

function emptyFilterDraft(): PortalSyncFilterDraft {
  return {
    kind: 'ALL',
    from: '',
    to: '',
    room: '',
    q: '',
    stayStatus: 'ALL',
  };
}

function PortalSyncViewFromContext() {
  const ctx = useOptionalPortalSync();
  if (!ctx) return null;
  return <PortalSyncViewContent sync={ctx} />;
}

export interface PortalSyncViewProps {
  controller?: PortalSyncController;
}

export function PortalSyncView({ controller }: PortalSyncViewProps = {}) {
  const existingContext = useOptionalPortalSync();
  if (existingContext && !controller) {
    return <PortalSyncViewContent sync={existingContext} />;
  }
  return (
    <PortalSyncProvider controller={controller}>
      <PortalSyncViewFromContext />
    </PortalSyncProvider>
  );
}

function formatProgressText(
  progress: PortalSyncProgress | null,
  syncingInOtherTab: boolean,
  tProgress: (key: string, values?: Record<string, string | number>) => string,
  tTable: (key: string) => string,
): string {
  if (syncingInOtherTab && !progress) {
    return tProgress('otherTab');
  }
  if (!progress) {
    return tProgress('ping');
  }
  const kindLabel =
    progress.kind === 'VN'
      ? tTable('kindShortVn')
      : progress.kind === 'FOREIGN'
        ? tTable('kindShortForeign')
        : '';

  if (progress.phase === 'PING') return tProgress('ping');
  if (progress.phase === 'HISTORY') {
    return tProgress('history', {
      kind: kindLabel,
      month: progress.month ?? '—',
      page: progress.page + 1,
    });
  }
  if (progress.phase === 'CURRENT') {
    return tProgress('current', {
      kind: kindLabel,
      page: progress.page + 1,
    });
  }
  if (progress.phase === 'FINISHING') return tProgress('finishing');
  if (progress.phase === 'OH_STATUS') return tProgress('ohStatus');
  if (progress.phase === 'OH_FETCH') {
    return tProgress('ohFetch', {
      dateFrom: progress.dateFrom ? formatDisplayDate(progress.dateFrom) : '—',
      dateTo: progress.dateTo ? formatDisplayDate(progress.dateTo) : '—',
    });
  }
  if (progress.phase === 'OH_BATCH') {
    return tProgress('ohBatch', {
      batch: progress.batch ?? 1,
      totalBatches: progress.totalBatches ?? 1,
    });
  }
  return tProgress('ohFinishing');
}

function PortalSyncViewContent({ sync }: { sync: PortalSyncContextValue }) {
  const t = useTranslations('portalSync');
  const tPages = useTranslations('pages.portalSync');
  const tNav = useTranslations('nav');
  const tCommon = useTranslations('common');
  const { locale } = useAppLocale();

  const { snapshot, status, ohStatus, isStatusLoading, isOhStatusLoading } = sync;
  const isRunning = snapshot.isSyncing || snapshot.syncingInOtherTab;

  const [installGuideOpen, setInstallGuideOpen] = React.useState(false);
  const [draft, setDraft] = React.useState<PortalSyncFilterDraft>(emptyFilterDraft);
  const [applied, setApplied] = React.useState<PortalSyncFilterDraft>(emptyFilterDraft);
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(20);

  const catalogQuery = useCatalog();
  const nationLabelByIso3 = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const nation of catalogQuery.data?.nations ?? []) {
      const label = locale === 'en' ? nation.nameEn : nation.nameVi;
      map.set(nation.iso3.toUpperCase(), `${label} (${nation.iso3})`);
    }
    return map;
  }, [catalogQuery.data?.nations, locale]);

  const declarationQueryParams = React.useMemo(
    () => ({
      kind: applied.kind === 'ALL' ? undefined : applied.kind,
      from: applied.from || undefined,
      to: applied.to || undefined,
      room: applied.room.trim() || undefined,
      q: applied.q.trim() || undefined,
      stayStatus: applied.stayStatus === 'ALL' ? undefined : applied.stayStatus,
      page,
      pageSize,
    }),
    [applied, page, pageSize],
  );

  const declarationsQuery = usePortalDeclarations(declarationQueryParams);

  const handleApplyFilters = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setApplied({ ...draft });
  };

  const handleResetFilters = () => {
    const clean = emptyFilterDraft();
    setDraft(clean);
    setApplied(clean);
    setPage(1);
  };

  const kindOptions = React.useMemo<readonly SelectOption<KindFilterValue>[]>(
    () => [
      { value: 'ALL', label: t('filters.kindAll') },
      { value: 'VN', label: t('filters.kindVn') },
      { value: 'FOREIGN', label: t('filters.kindForeign') },
    ],
    [t],
  );

  const stayStatusOptions = React.useMemo<readonly SelectOption<StayStatusFilterValue>[]>(
    () => [
      { value: 'ALL', label: t('filters.stayAll') },
      { value: 'IN_HOUSE', label: t('filters.stayInHouse') },
      { value: 'CHECKED_OUT', label: t('filters.stayCheckedOut') },
    ],
    [t],
  );

  const columns = React.useMemo<readonly DataTableColumn<PortalDeclarationRow>[]>(
    () => [
      {
        id: 'kind',
        header: t('table.columns.kind'),
        accessorKey: 'kind',
        align: 'center',
        cell: (row) => (
          <Badge variant={row.kind === 'VN' ? 'brand' : 'info'} size="sm">
            {row.kind === 'VN' ? t('table.kindShortVn') : t('table.kindShortForeign')}
          </Badge>
        ),
      },
      {
        id: 'fullName',
        header: t('table.columns.fullName'),
        accessorKey: 'fullName',
        cell: (row) => (
          <span className="font-medium text-[var(--color-text)] whitespace-nowrap">
            {row.fullName}
          </span>
        ),
      },
      {
        id: 'dob',
        header: t('table.columns.dob'),
        accessorKey: 'dob',
        cell: (row) => (
          <span className="font-[var(--font-mono)] text-xs whitespace-nowrap tabular-nums">
            {row.dob ? formatDisplayDate(row.dob) : '—'}
          </span>
        ),
      },
      {
        id: 'gender',
        header: t('table.columns.gender'),
        accessorKey: 'gender',
        align: 'center',
        cell: (row) =>
          row.gender === 'MALE'
            ? t('table.genderMale')
            : row.gender === 'FEMALE'
              ? t('table.genderFemale')
              : '—',
      },
      {
        id: 'nationalityIso3',
        header: t('table.columns.nationality'),
        accessorKey: 'nationalityIso3',
        cell: (row) => {
          if (!row.nationalityIso3) return '—';
          const code = row.nationalityIso3.toUpperCase();
          return (
            <span className="whitespace-nowrap">{nationLabelByIso3.get(code) ?? code}</span>
          );
        },
      },
      {
        id: 'documentNumber',
        header: t('table.columns.documentNumber'),
        accessorKey: 'documentNumber',
        cell: (row) =>
          row.documentNumber ? (
            <span className="font-[var(--font-mono)] text-xs whitespace-nowrap">
              {row.documentNumber}
            </span>
          ) : (
            '—'
          ),
      },
      {
        id: 'roomNumber',
        header: t('table.columns.roomNumber'),
        accessorKey: 'roomNumber',
        align: 'center',
        cell: (row) =>
          row.roomNumber ? (
            <Badge variant="outline" size="sm" className="font-[var(--font-mono)]">
              {row.roomNumber}
            </Badge>
          ) : (
            '—'
          ),
      },
      {
        id: 'arrivalAt',
        header: t('table.columns.arrivalAt'),
        accessorKey: 'arrivalAt',
        cell: (row) => (
          <span className="font-[var(--font-mono)] text-xs whitespace-nowrap tabular-nums">
            {row.arrivalAt ? formatDisplayDate(row.arrivalAt) : '—'}
          </span>
        ),
      },
      {
        id: 'expectedDepartureAt',
        header: t('table.columns.expectedDepartureAt'),
        accessorKey: 'expectedDepartureAt',
        cell: (row) => (
          <span className="font-[var(--font-mono)] text-xs whitespace-nowrap tabular-nums">
            {row.expectedDepartureAt ? formatDisplayDate(row.expectedDepartureAt) : '—'}
          </span>
        ),
      },
      {
        id: 'departedAt',
        header: t('table.columns.departedAt'),
        accessorKey: 'departedAt',
        cell: (row) =>
          row.departedAt ? (
            <span className="font-[var(--font-mono)] text-xs whitespace-nowrap tabular-nums">
              {formatDisplayDate(row.departedAt)}
            </span>
          ) : (
            <Badge variant="info" size="sm">
              {t('table.inHouseBadge')}
            </Badge>
          ),
      },
      {
        id: 'enteredBy',
        header: t('table.columns.enteredBy'),
        accessorKey: 'enteredBy',
        cell: (row) => (
          <span className="whitespace-nowrap text-[var(--color-text-secondary)]">
            {row.enteredBy ?? '—'}
          </span>
        ),
      },
      {
        id: 'reservationCode',
        header: t('table.columns.reservationCode'),
        accessorKey: 'reservationCode',
        cell: (row) =>
          row.reservationId && row.reservationCode ? (
            <Link
              href={`/reservations/${row.reservationId}`}
              aria-label={t('table.openReservation', { code: row.reservationCode })}
              data-testid={`declaration-res-link-${row.portalId}`}
              className="inline-flex max-xl:min-h-[44px] max-xl:min-w-[44px] items-center gap-1 font-[var(--font-mono)] font-bold text-[var(--color-brand-700)] hover:underline whitespace-nowrap"
            >
              <span>{row.reservationCode}</span>
              <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
            </Link>
          ) : row.reservationCode ? (
            <span className="font-[var(--font-mono)] text-xs font-semibold text-[var(--color-text-secondary)]">
              {row.reservationCode}
            </span>
          ) : (
            '—'
          ),
      },
    ],
    [nationLabelByIso3, t],
  );

  const nextAutoSyncIso = snapshot.nextAutoSyncAt;

  const activeKbttError =
    snapshot.kbttError ??
    (status?.lastRun?.status === 'FAILED' &&
    !(status.lastRun.error === 'NOT_LOGGED_IN' && snapshot.portalLoggedIn)
      ? {
          code: status.lastRun.error === 'NOT_LOGGED_IN' ? 'NOT_LOGGED_IN' : 'SYNC_ERROR',
          message: status.lastRun.error ?? t('errors.genericError'),
          at: status.lastRun.finishedAt ?? status.lastRun.startedAt,
        }
      : null);

  const activeOhError =
    snapshot.ohError ??
    (ohStatus?.lastRun?.status === 'FAILED' &&
    !(ohStatus.lastRun.error === 'NOT_LOGGED_IN' && snapshot.ohLoggedIn)
      ? {
          code: ohStatus.lastRun.error === 'NOT_LOGGED_IN' ? 'NOT_LOGGED_IN' : 'SYNC_ERROR',
          message: ohStatus.lastRun.error ?? t('errors.genericError'),
          at: ohStatus.lastRun.finishedAt ?? ohStatus.lastRun.startedAt,
        }
      : null);

  const isKbttNotLoggedInError = activeKbttError?.code === 'NOT_LOGGED_IN';
  const isOhNotLoggedInError = activeOhError?.code === 'NOT_LOGGED_IN';

  const matchingOhSkipReasons = React.useMemo(() => {
    const run = ohStatus?.lastRun;
    const summary = snapshot.lastOhSkipReasons;
    if (!run || run.skipped <= 0 || !summary || summary.runId !== run.id) {
      return [];
    }
    return Object.entries(summary.counts).filter(
      (entry): entry is [OneHotelSkipReasonType, number] =>
        typeof entry[1] === 'number' && entry[1] > 0,
    );
  }, [ohStatus?.lastRun, snapshot.lastOhSkipReasons]);

  const isOhProgress = Boolean(snapshot.progress?.phase.startsWith('OH_'));

  return (
    <div className="flex flex-col">
      <PageHeader
        title={tPages('title')}
        description={tPages('description')}
        breadcrumbs={[
          { label: tCommon('home'), href: '/frontdesk' },
          { label: tNav('groups.residence') },
          { label: tNav('items.portalSync') },
        ]}
        badge={
          status || ohStatus ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {status ? (
                <Badge variant="brand" data-testid="portal-sync-counts-badge">
                  {t('cards.storedCounts', {
                    vn: status.counts.VN,
                    foreign: status.counts.FOREIGN,
                  })}
                </Badge>
              ) : null}
              {ohStatus ? (
                <Badge variant="info" data-testid="onehotel-active-badge">
                  {t('cards.ohActiveBadge', { count: ohStatus.activeImported })}
                </Badge>
              ) : null}
            </div>
          ) : null
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isRunning || snapshot.extensionStatus === 'checking'}
              onClick={() => void sync.recheckConnection()}
              leftIcon={<ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />}
              data-testid="portal-sync-recheck-btn"
            >
              {t('actions.recheck')}
            </Button>

            {snapshot.isSyncing ? (
              <Button
                type="button"
                variant="danger"
                size="sm"
                onClick={() => sync.cancelSync()}
                leftIcon={<X className="h-3.5 w-3.5" aria-hidden="true" />}
                data-testid="portal-sync-cancel-btn"
              >
                {t('actions.cancelSync')}
              </Button>
            ) : (
              <Button
                type="button"
                variant="primary"
                size="sm"
                disabled={isRunning}
                loading={isRunning}
                onClick={() => void sync.runManualSync()}
                leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                data-testid="portal-sync-now-btn"
              >
                {t('actions.syncNow')}
              </Button>
            )}
          </div>
        }
      />

      <div className="mx-auto w-full max-w-[1600px] space-y-4 px-4 py-4 sm:px-5">
        {/* Top Connection & Schedule Grid */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {/* Card 1: Chrome Extension */}
          <Card data-testid="portal-sync-card-extension">
            <CardContent className="flex h-full flex-col justify-between gap-2.5 p-4">
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                    <Puzzle className="h-4 w-4 text-[var(--color-brand)]" aria-hidden="true" />
                    <span>{t('cards.extensionTitle')}</span>
                  </div>
                  {snapshot.extensionStatus === 'checking' ? (
                    <Badge variant="default" size="sm" className="gap-1">
                      <Spinner size="xs" />
                      <span>{t('cards.extensionChecking')}</span>
                    </Badge>
                  ) : snapshot.extensionStatus === 'installed' ? (
                    <Badge variant="success" size="sm" data-testid="ext-status-installed">
                      {snapshot.extensionVersion
                        ? t('cards.extensionInstalled', { version: snapshot.extensionVersion })
                        : t('cards.extensionInstalledNoVersion')}
                    </Badge>
                  ) : (
                    <Badge variant="warning" size="sm" data-testid="ext-status-missing">
                      {t('cards.extensionNotInstalled')}
                    </Badge>
                  )}
                </div>

                <p className="text-xs text-[var(--color-text-secondary)]">
                  {snapshot.extensionStatus === 'installed'
                    ? t('cards.extensionInstalledHint')
                    : t('cards.extensionMissingHint')}
                </p>
              </div>

              {snapshot.extensionStatus === 'not_installed' ? (
                <div>
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => setInstallGuideOpen(true)}
                    leftIcon={<BookOpen className="h-3.5 w-3.5" aria-hidden="true" />}
                    data-testid="open-install-guide-btn"
                  >
                    {t('actions.installGuide')}
                  </Button>
                </div>
              ) : null}
            </CardContent>
          </Card>

          {/* Card 2: KBTT Portal Session */}
          <Card data-testid="portal-sync-card-portal">
            <CardContent className="flex h-full flex-col justify-between gap-2.5 p-4">
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                    <LogIn className="h-4 w-4 text-[var(--color-brand)]" aria-hidden="true" />
                    <span>{t('cards.portalTitle')}</span>
                  </div>
                  {snapshot.extensionStatus !== 'installed' ? (
                    <Badge variant="default" size="sm">
                      {t('cards.portalWaitingExt')}
                    </Badge>
                  ) : snapshot.portalLoggedIn ? (
                    <Badge variant="success" size="sm" data-testid="portal-status-logged-in">
                      {t('cards.portalLoggedIn')}
                    </Badge>
                  ) : (
                    <Badge variant="warning" size="sm" data-testid="portal-status-not-logged-in">
                      {t('cards.portalNotLoggedIn')}
                    </Badge>
                  )}
                </div>

                <p className="text-xs text-[var(--color-text-secondary)]">
                  {snapshot.extensionStatus === 'installed' && snapshot.portalLoggedIn
                    ? t('cards.portalLoggedInHint')
                    : t('cards.portalNotLoggedInHint')}
                </p>
              </div>

              {snapshot.extensionStatus === 'installed' ? (
                <div>
                  <Button
                    type="button"
                    variant={snapshot.portalLoggedIn ? 'outline' : 'primary'}
                    size="xs"
                    onClick={() => void sync.openPortalLogin()}
                    leftIcon={<ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />}
                    data-testid="portal-open-login-btn"
                  >
                    {snapshot.portalLoggedIn ? t('actions.openPortal') : t('actions.openLogin')}
                  </Button>
                </div>
              ) : null}
            </CardContent>
          </Card>

          {/* Card 3: Next Auto Sync & Totals */}
          <Card data-testid="portal-sync-card-next-auto">
            <CardContent className="flex h-full flex-col gap-2.5 p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                  <Clock className="h-4 w-4 text-[var(--color-brand)]" aria-hidden="true" />
                  <span>{t('cards.nextAutoTitle')}</span>
                </div>
                {status ? (
                  <Badge variant="default" size="sm">
                    {t('cards.intervalLabel', { minutes: status.intervalMinutes })}
                  </Badge>
                ) : null}
              </div>

              {isStatusLoading ? (
                <div className="space-y-1.5">
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-3 w-4/5" />
                </div>
              ) : (
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-[var(--color-text)] font-[var(--font-mono)] tabular-nums">
                    {isRunning
                      ? t('cards.nextAutoRunning')
                      : nextAutoSyncIso
                        ? formatDisplayDateTime(nextAutoSyncIso)
                        : t('cards.nextAutoReady')}
                  </p>
                  {status ? (
                    <p className="text-xs text-[var(--color-text-secondary)] tabular-nums">
                      {t('cards.storedCounts', {
                        vn: status.counts.VN,
                        foreign: status.counts.FOREIGN,
                      })}
                    </p>
                  ) : null}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Sync Runs Grid: KBTT + One Hotel */}
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {/* Card 4: KBTT Last Sync Run */}
          <Card data-testid="portal-sync-card-last-run">
            <CardContent className="flex h-full flex-col gap-2.5 p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                  <CheckCircle2 className="h-4 w-4 text-[var(--color-brand)]" aria-hidden="true" />
                  <span>{t('cards.lastRunTitle')}</span>
                </div>
                {status?.lastRun ? (
                  <Badge
                    size="sm"
                    variant={
                      status.lastRun.status === 'SUCCESS'
                        ? 'success'
                        : status.lastRun.status === 'RUNNING'
                          ? 'info'
                          : 'danger'
                    }
                    data-testid="last-run-status-badge"
                  >
                    {t(`runStatus.${status.lastRun.status}`)}
                  </Badge>
                ) : null}
              </div>

              {isStatusLoading ? (
                <div className="space-y-1.5">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-3 w-full" />
                </div>
              ) : status?.lastRun ? (
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-[var(--color-text)]">
                    <span className="font-[var(--font-mono)] tabular-nums">
                      {formatDisplayDateTime(status.lastRun.finishedAt ?? status.lastRun.startedAt)}
                    </span>
                    <Badge variant="outline" size="sm">
                      {t(`triggers.${status.lastRun.trigger}`)}
                    </Badge>
                  </div>
                  <p className="text-xs text-[var(--color-text-secondary)] tabular-nums">
                    {t('cards.runStats', {
                      created: status.lastRun.created,
                      updated: status.lastRun.updated,
                      skipped: status.lastRun.skipped,
                    })}
                  </p>
                </div>
              ) : (
                <div className="space-y-1">
                  <p className="text-sm font-medium text-[var(--color-text)]">
                    {t('cards.neverSynced')}
                  </p>
                  {status ? (
                    <p className="text-xs text-[var(--color-text-muted)] font-[var(--font-mono)]">
                      {t('cards.fetchFromLabel', { date: formatDisplayDate(status.fetchFrom) })}
                    </p>
                  ) : null}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Card 5: One Hotel Sync Status */}
          <Card data-testid="portal-sync-card-onehotel">
            <CardContent className="flex h-full flex-col justify-between gap-2.5 p-4">
              <div className="space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                    <Building2 className="h-4 w-4 text-[var(--color-brand)]" aria-hidden="true" />
                    <span>{t('cards.ohTitle')}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {snapshot.extensionStatus !== 'installed' ? (
                      <Badge variant="default" size="sm">
                        {t('cards.portalWaitingExt')}
                      </Badge>
                    ) : snapshot.ohLoggedIn ? (
                      <Badge variant="success" size="sm" data-testid="oh-status-logged-in">
                        {t('cards.portalLoggedIn')}
                      </Badge>
                    ) : (
                      <Badge variant="warning" size="sm" data-testid="oh-status-not-logged-in">
                        {t('cards.portalNotLoggedIn')}
                      </Badge>
                    )}

                    {ohStatus?.lastRun ? (
                      <Badge
                        size="sm"
                        variant={
                          ohStatus.lastRun.status === 'SUCCESS'
                            ? 'success'
                            : ohStatus.lastRun.status === 'RUNNING'
                              ? 'info'
                              : 'danger'
                        }
                        data-testid="oh-last-run-status-badge"
                      >
                        {t(`runStatus.${ohStatus.lastRun.status}`)}
                      </Badge>
                    ) : null}
                  </div>
                </div>

                {isOhStatusLoading ? (
                  <div className="space-y-1.5">
                    <Skeleton className="h-4 w-3/4" />
                    <Skeleton className="h-3 w-full" />
                  </div>
                ) : ohStatus?.lastRun ? (
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-[var(--color-text)]">
                      <span className="font-[var(--font-mono)] tabular-nums" data-testid="oh-last-run-time">
                        {formatDisplayDateTime(
                          ohStatus.lastRun.finishedAt ?? ohStatus.lastRun.startedAt,
                        )}
                      </span>
                      <Badge variant="outline" size="sm">
                        {t(`triggers.${ohStatus.lastRun.trigger}`)}
                      </Badge>
                    </div>

                    <p
                      className="text-xs text-[var(--color-text-secondary)] tabular-nums"
                      data-testid="oh-last-run-stats"
                    >
                      {t('cards.ohRunStats', {
                        created: ohStatus.lastRun.created,
                        updated: ohStatus.lastRun.updated,
                        cancelled: ohStatus.lastRun.cancelled,
                        skipped: ohStatus.lastRun.skipped,
                      })}
                    </p>

                    <p
                      className="text-xs text-[var(--color-text-muted)] font-[var(--font-mono)] tabular-nums"
                      data-testid="oh-sync-scope-line"
                    >
                      {t('cards.ohSyncScope', {
                        date: formatDisplayDate(ohStatus.syncFrom),
                        active: ohStatus.activeImported,
                      })}
                    </p>

                    {matchingOhSkipReasons.length > 0 ? (
                      <div
                        className="flex flex-wrap items-center gap-1.5 pt-0.5"
                        data-testid="oh-skip-reasons-summary"
                      >
                        <span className="text-xs font-medium text-[var(--color-text-secondary)]">
                          {t('cards.ohSkipReasonsTitle')}
                        </span>
                        {matchingOhSkipReasons.map(([reason, count]) => (
                          <Badge key={reason} variant="warning" size="sm">
                            {t('cards.ohSkipReasonItem', {
                              reason: t(`skipReasons.${reason}`),
                              count,
                            })}
                          </Badge>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-[var(--color-text)]">
                      {t('cards.neverSynced')}
                    </p>
                    {ohStatus ? (
                      <p
                        className="text-xs text-[var(--color-text-muted)] font-[var(--font-mono)] tabular-nums"
                        data-testid="oh-sync-scope-line"
                      >
                        {t('cards.ohSyncScope', {
                          date: formatDisplayDate(ohStatus.syncFrom),
                          active: ohStatus.activeImported,
                        })}
                      </p>
                    ) : null}
                  </div>
                )}
              </div>

              {snapshot.extensionStatus === 'installed' ? (
                <div>
                  <Button
                    type="button"
                    variant={snapshot.ohLoggedIn ? 'outline' : 'primary'}
                    size="xs"
                    onClick={() => void sync.openOneHotelLogin()}
                    leftIcon={<ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />}
                    data-testid="oh-open-login-btn"
                  >
                    {snapshot.ohLoggedIn ? t('actions.openOneHotel') : t('actions.openOneHotelLogin')}
                  </Button>
                </div>
              ) : null}
            </CardContent>
          </Card>
        </div>

        {/* One Hotel Priority Note */}
        <div
          data-testid="onehotel-priority-note"
          className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--color-info-200)] bg-[var(--color-info-50)] px-3.5 py-2.5 text-xs text-[var(--color-info-700)]"
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p className="font-medium leading-relaxed">{t('cards.ohPriorityNote')}</p>
        </div>

        {/* Active Sync Progress Bar */}
        {isRunning ? (
          <Card
            className="border-[var(--color-brand-200)] bg-[var(--color-brand-50)]"
            data-testid="portal-sync-progress-card"
          >
            <CardContent className="space-y-2.5 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-[var(--color-brand-800)]">
                  <Spinner size="sm" className="text-[var(--color-brand)]" />
                  <span>
                    {formatProgressText(
                      snapshot.progress,
                      snapshot.syncingInOtherTab,
                      (k, vals) => t(`progress.${k}`, vals),
                      (k) => t(`table.${k}`),
                    )}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-[var(--font-mono)] text-xs font-semibold text-[var(--color-brand-700)] tabular-nums">
                    {isOhProgress
                      ? t('progress.ohRowsProcessed', { count: snapshot.progress?.rowsDone ?? 0 })
                      : t('progress.rowsProcessed', { count: snapshot.progress?.rowsDone ?? 0 })}
                  </span>
                  {snapshot.isSyncing ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() => sync.cancelSync()}
                      data-testid="portal-sync-progress-cancel-btn"
                    >
                      {t('actions.cancelSync')}
                    </Button>
                  ) : null}
                </div>
              </div>

              <div
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={snapshot.progress?.percent ?? 0}
                aria-label={t('actions.syncing')}
                className="h-2 w-full overflow-hidden rounded-[var(--radius-full)] bg-white/80"
              >
                <div
                  className="h-full rounded-[var(--radius-full)] bg-[var(--color-brand)] transition-all duration-300"
                  style={{ width: `${Math.max(4, snapshot.progress?.percent ?? 0)}%` }}
                />
              </div>
            </CardContent>
          </Card>
        ) : null}

        {/* KBTT Error Banner */}
        {activeKbttError && !isRunning ? (
          <div
            role="alert"
            data-testid="portal-sync-error-banner"
            className={cn(
              'flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border px-4 py-3 text-sm',
              isKbttNotLoggedInError
                ? 'border-[var(--color-warning-200)] bg-[var(--color-warning-50)] text-[var(--color-warning-700)]'
                : 'border-[var(--color-danger-200)] bg-[var(--color-danger-50)] text-[var(--color-danger-700)]',
            )}
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-semibold">
                  {isKbttNotLoggedInError
                    ? t('errors.notLoggedInTitle')
                    : t('errors.syncFailedTitle')}
                </p>
                <p className="text-xs">
                  {isKbttNotLoggedInError ? t('errors.notLoggedInBody') : activeKbttError.message}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isKbttNotLoggedInError ? (
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  onClick={() => void sync.openPortalLogin()}
                  leftIcon={<ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />}
                  data-testid="error-open-login-btn"
                >
                  {t('actions.openLogin')}
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void sync.runManualSync()}
                >
                  {t('actions.retry')}
                </Button>
              )}
            </div>
          </div>
        ) : null}

        {/* One Hotel Error Banner */}
        {activeOhError && !isRunning ? (
          <div
            role="alert"
            data-testid="onehotel-sync-error-banner"
            className={cn(
              'flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border px-4 py-3 text-sm',
              isOhNotLoggedInError
                ? 'border-[var(--color-warning-200)] bg-[var(--color-warning-50)] text-[var(--color-warning-700)]'
                : 'border-[var(--color-danger-200)] bg-[var(--color-danger-50)] text-[var(--color-danger-700)]',
            )}
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-semibold">
                  {isOhNotLoggedInError
                    ? t('errors.ohNotLoggedInTitle')
                    : t('errors.ohSyncFailedTitle')}
                </p>
                <p className="text-xs">
                  {isOhNotLoggedInError ? t('errors.ohNotLoggedInBody') : activeOhError.message}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isOhNotLoggedInError ? (
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  onClick={() => void sync.openOneHotelLogin()}
                  leftIcon={<ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />}
                  data-testid="oh-error-open-login-btn"
                >
                  {t('actions.openOneHotelLogin')}
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void sync.runManualSync()}
                >
                  {t('actions.retry')}
                </Button>
              )}
            </div>
          </div>
        ) : null}

        {/* Filters */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <span>{t('filters.title')}</span>
              {declarationsQuery.data ? (
                <Badge variant="default" data-testid="declarations-total-badge">
                  {t('filters.totalBadge', { total: declarationsQuery.data.total })}
                </Badge>
              ) : null}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleApplyFilters} className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
                <FormField label={t('filters.kindLabel')} htmlFor="ps-kind">
                  <Select
                    id="ps-kind"
                    options={kindOptions}
                    value={draft.kind}
                    onValueChange={(v) =>
                      setDraft((prev) => ({ ...prev, kind: v ?? 'ALL' }))
                    }
                    aria-label={t('filters.kindLabel')}
                  />
                </FormField>

                <FormField label={t('filters.fromLabel')} htmlFor="ps-from">
                  <DatePicker
                    id="ps-from"
                    value={draft.from || null}
                    onValueChange={(v) => setDraft((prev) => ({ ...prev, from: v ?? '' }))}
                    locale={locale}
                  />
                </FormField>

                <FormField label={t('filters.toLabel')} htmlFor="ps-to">
                  <DatePicker
                    id="ps-to"
                    value={draft.to || null}
                    onValueChange={(v) => setDraft((prev) => ({ ...prev, to: v ?? '' }))}
                    locale={locale}
                  />
                </FormField>

                <FormField label={t('filters.roomLabel')} htmlFor="ps-room">
                  <Input
                    id="ps-room"
                    maxLength={10}
                    value={draft.room}
                    onChange={(e) => setDraft((prev) => ({ ...prev, room: e.target.value }))}
                    placeholder={t('filters.roomPlaceholder')}
                    data-testid="filter-room-input"
                  />
                </FormField>

                <FormField label={t('filters.queryLabel')} htmlFor="ps-query">
                  <Input
                    id="ps-query"
                    maxLength={100}
                    value={draft.q}
                    onChange={(e) => setDraft((prev) => ({ ...prev, q: e.target.value }))}
                    placeholder={t('filters.queryPlaceholder')}
                    leftAddon={<Search className="h-3.5 w-3.5" aria-hidden="true" />}
                    data-testid="filter-query-input"
                  />
                </FormField>

                <FormField label={t('filters.stayStatusLabel')} htmlFor="ps-stay-status">
                  <Select
                    id="ps-stay-status"
                    options={stayStatusOptions}
                    value={draft.stayStatus}
                    onValueChange={(v) =>
                      setDraft((prev) => ({ ...prev, stayStatus: v ?? 'ALL' }))
                    }
                    aria-label={t('filters.stayStatusLabel')}
                  />
                </FormField>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--color-border-subtle)] pt-3">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleResetFilters}
                  leftIcon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
                  data-testid="filter-reset-btn"
                >
                  {t('filters.reset')}
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  loading={declarationsQuery.isFetching}
                  leftIcon={<Search className="h-3.5 w-3.5" aria-hidden="true" />}
                  data-testid="filter-apply-btn"
                >
                  {t('filters.apply')}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {declarationsQuery.isError ? (
          <div
            role="alert"
            className="flex items-center justify-between rounded-[var(--radius-md)] border border-[var(--color-danger-200)] bg-[var(--color-danger-50)] px-4 py-3 text-sm text-[var(--color-danger-700)]"
          >
            <span>
              {isApiClientError(declarationsQuery.error)
                ? declarationsQuery.error.message
                : t('errors.loadError')}
            </span>
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={() => void declarationsQuery.refetch()}
            >
              {tCommon('retry')}
            </Button>
          </div>
        ) : null}

        <DataTable
          dense
          stickyHeader
          stickyFirstColumn={false}
          caption={t('table.caption')}
          loading={declarationsQuery.isLoading}
          data={declarationsQuery.data?.items ?? []}
          columns={columns}
          getRowId={(row) => row.id}
          emptyTitle={t('table.emptyTitle')}
          emptyDescription={t('table.emptyDesc')}
          pagination={
            declarationsQuery.data
              ? {
                  page: declarationsQuery.data.page,
                  pageSize: declarationsQuery.data.pageSize,
                  total: declarationsQuery.data.total,
                  onPageChange: (nextPage) => setPage(nextPage),
                  pageSizeOptions: [10, 20, 50],
                  onPageSizeChange: (nextSize) => {
                    setPageSize(nextSize);
                    setPage(1);
                  },
                }
              : undefined
          }
        />
      </div>

      <ExtensionInstallDialog open={installGuideOpen} onOpenChange={setInstallGuideOpen} />
    </div>
  );
}
