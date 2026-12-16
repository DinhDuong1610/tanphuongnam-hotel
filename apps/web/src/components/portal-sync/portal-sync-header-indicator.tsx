'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { cn, Tooltip, TooltipContent, TooltipTrigger } from '@tpn/ui';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { useOptionalPortalSync } from './portal-sync-provider';

export function PortalSyncHeaderIndicator({ disabled = false }: { disabled?: boolean }) {
  const t = useTranslations('portalSync.indicator');
  const sync = useOptionalPortalSync();

  const isRunning = Boolean(sync?.snapshot.isSyncing || sync?.snapshot.syncingInOtherTab);
  const kbttRunFailed = Boolean(
    sync?.status?.lastRun?.status === 'FAILED' &&
      !(sync.status.lastRun.error === 'NOT_LOGGED_IN' && sync.snapshot.portalLoggedIn),
  );
  const ohRunFailed = Boolean(
    sync?.ohStatus?.lastRun?.status === 'FAILED' &&
      !(sync.ohStatus.lastRun.error === 'NOT_LOGGED_IN' && sync.snapshot.ohLoggedIn),
  );
  const hasError = Boolean(
    !isRunning && (sync?.snapshot.lastError !== null || kbttRunFailed || ohRunFailed),
  );
  const hasSyncedOk = Boolean(
    !isRunning &&
      !hasError &&
      (sync?.status?.lastRun?.status === 'SUCCESS' || sync?.ohStatus?.lastRun?.status === 'SUCCESS'),
  );

  const syncState = isRunning ? 'syncing' : hasError ? 'error' : 'idle';
  const label = isRunning ? t('syncing') : hasError ? t('error') : t('idle');

  return (
    <Tooltip delayDuration={100}>
      <TooltipTrigger asChild>
        <Link
          href={disabled ? '/account/change-password' : '/residence/portal-sync'}
          aria-label={label}
          aria-disabled={disabled || undefined}
          data-testid="portal-sync-header-indicator"
          data-sync-state={syncState}
          className={cn(
            'relative inline-flex h-8 w-8 max-xl:h-[44px] max-xl:w-[44px] max-xl:min-h-[44px] max-xl:min-w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-sm)] border shadow-[var(--shadow-xs)] transition-colors',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)]',
            disabled && 'pointer-events-none opacity-50',
            isRunning
              ? 'border-[var(--color-brand-200)] bg-[var(--color-brand-50)] text-[var(--color-brand-700)] hover:bg-[var(--color-brand-100)]'
              : hasError
                ? 'border-[var(--color-danger-200)] bg-[var(--color-danger-50)] text-[var(--color-danger-700)] hover:bg-[var(--color-danger-200)]/40'
                : hasSyncedOk
                  ? 'border-[var(--color-success-200)] bg-[var(--color-success-50)] text-[var(--color-success-700)] hover:bg-[var(--color-success-200)]/40'
                  : 'border-[var(--color-info-200)] bg-[var(--color-info-50)] text-[var(--color-info-700)] hover:bg-[var(--color-info-200)]/40',
          )}
        >
          {hasError ? (
            <AlertCircle className="h-4 w-4 text-[var(--color-danger-600)]" aria-hidden="true" />
          ) : (
            <RefreshCw
              className={cn('h-4 w-4', isRunning && 'animate-spin text-[var(--color-brand)]')}
              aria-hidden="true"
            />
          )}
          <span
            aria-hidden="true"
            className={cn(
              'absolute right-1 top-1 h-2 w-2 rounded-full',
              isRunning
                ? 'bg-[var(--color-brand)]'
                : hasError
                  ? 'bg-[var(--color-danger-600)]'
                  : hasSyncedOk
                    ? 'bg-[var(--color-success-600)]'
                    : 'bg-[var(--color-info-600)]',
            )}
          />
        </Link>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
