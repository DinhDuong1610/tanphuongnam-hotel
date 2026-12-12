'use client';

import * as React from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Spinner } from '@tpn/ui';
import { useMe } from '@/lib/api';
import { getSafeRedirectPath } from '@/lib/auth/redirect';
import { AppShell } from '@/components/shell/app-shell';

function AuthGuardInner({ children }: { children: React.ReactNode }) {
  const t = useTranslations('app');
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const meQuery = useMe();

  const queryString = searchParams.toString();
  const currentFullPath = queryString ? `${pathname}?${queryString}` : pathname;
  const user = meQuery.data?.user;

  React.useEffect(() => {
    if (meQuery.isPending) return;

    if (meQuery.isError || !user) {
      const targetNext = getSafeRedirectPath(currentFullPath, '/frontdesk');
      const loginUrl =
        targetNext && targetNext !== '/frontdesk'
          ? `/login?next=${encodeURIComponent(targetNext)}`
          : '/login?next=%2Ffrontdesk';
      router.replace(loginUrl);
      return;
    }

    if (user.mustChangePassword && pathname !== '/account/change-password') {
      const targetNext = getSafeRedirectPath(currentFullPath, '/frontdesk');
      router.replace(`/account/change-password?next=${encodeURIComponent(targetNext)}`);
    }
  }, [currentFullPath, meQuery.isError, meQuery.isPending, pathname, router, user]);

  if (meQuery.isPending || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--color-bg)] p-4">
        <div className="flex items-center gap-2.5 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-3 text-[var(--text-sm)] text-[var(--color-text-muted)] shadow-[var(--shadow-xs)]">
          <Spinner size="sm" />
          <span>{t('loadingSession')}</span>
        </div>
      </div>
    );
  }

  if (user.mustChangePassword && pathname !== '/account/change-password') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--color-bg)] p-4">
        <div className="flex items-center gap-2.5 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-3 text-[var(--text-sm)] text-[var(--color-text-muted)] shadow-[var(--shadow-xs)]">
          <Spinner size="sm" />
          <span>{t('loadingSession')}</span>
        </div>
      </div>
    );
  }

  return <AppShell user={user}>{children}</AppShell>;
}

export function AuthGuard({ children }: { children: React.ReactNode }) {
  return (
    <React.Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[var(--color-bg)] p-4">
          <Spinner size="md" />
        </div>
      }
    >
      <AuthGuardInner>{children}</AuthGuardInner>
    </React.Suspense>
  );
}
