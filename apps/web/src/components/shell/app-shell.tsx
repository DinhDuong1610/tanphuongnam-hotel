'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { CurrentUser } from '@tpn/contracts';
import {
  Button,
  Drawer,
  DrawerBody,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  IconButton,
  cn,
} from '@tpn/ui';
import {
  AlertTriangle,
  Building2,
  ChevronDown,
  KeyRound,
  LogOut,
  Menu,
  User as UserIcon,
} from 'lucide-react';
import {
  type NavGroupConfig,
  getVisibleNavGroups,
  isNavGroupActive,
  isNavItemActive,
} from '@/i18n/navigation';
import { useCatalog, useLogout } from '@/lib/api';
import { LanguageSwitcher } from '@/components/i18n/language-switcher';
import { PortalSyncHeaderIndicator } from '@/components/portal-sync/portal-sync-header-indicator';
import { PortalSyncProvider } from '@/components/portal-sync/portal-sync-provider';

function UserAvatarInitial({ fullName }: { fullName: string }) {
  const initial = fullName.trim().charAt(0).toUpperCase() || 'N';
  return (
    <span
      aria-hidden="true"
      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--color-brand-100)] text-xs font-bold text-[var(--color-brand-700)]"
    >
      {initial}
    </span>
  );
}

function DesktopNav({
  groups,
  pathname,
  searchParams,
  disabled,
}: {
  groups: readonly NavGroupConfig[];
  pathname: string;
  searchParams: URLSearchParams;
  disabled: boolean;
}) {
  const t = useTranslations();

  return (
    <nav aria-label={t('nav.navigationTitle')} className="hidden xl:flex items-center gap-1">
      {groups.map((group) => {
        const active = isNavGroupActive(group, pathname, searchParams);
        if (group.href) {
          return (
            <Link
              key={group.id}
              href={disabled ? '/account/change-password' : group.href}
              aria-current={active ? 'page' : undefined}
              aria-disabled={disabled || undefined}
              className={cn(
                'inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-sm)] px-2.5 text-[var(--text-sm)] font-medium transition-colors whitespace-nowrap',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)]',
                disabled && 'pointer-events-none opacity-50',
                active
                  ? 'bg-[var(--color-brand-50)] text-[var(--color-brand-700)] font-semibold'
                  : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text)]',
              )}
            >
              {t(group.labelKey)}
            </Link>
          );
        }

        return (
          <DropdownMenu key={group.id}>
            <DropdownMenuTrigger asChild disabled={disabled}>
              <button
                type="button"
                className={cn(
                  'inline-flex h-8 items-center gap-1 rounded-[var(--radius-sm)] px-2.5 text-[var(--text-sm)] font-medium transition-colors whitespace-nowrap cursor-pointer',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)]',
                  'disabled:pointer-events-none disabled:opacity-50',
                  active
                    ? 'bg-[var(--color-brand-50)] text-[var(--color-brand-700)] font-semibold'
                    : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text)]',
                )}
              >
                <span>{t(group.labelKey)}</span>
                <ChevronDown className="h-3.5 w-3.5 opacity-70" aria-hidden="true" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="min-w-[13.5rem]">
              <DropdownMenuLabel>{t(group.labelKey)}</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {(group.items ?? []).map((item) => {
                const itemActive = isNavItemActive(item, pathname, searchParams);
                return (
                  <DropdownMenuItem key={item.id} asChild>
                    <Link
                      href={item.href}
                      aria-current={itemActive ? 'page' : undefined}
                      className={cn(
                        'w-full',
                        itemActive && 'bg-[var(--color-brand-50)] font-semibold text-[var(--color-brand-700)]',
                      )}
                    >
                      {t(item.labelKey)}
                    </Link>
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuContent>
          </DropdownMenu>
        );
      })}
    </nav>
  );
}

function MobileNavGroup({
  group,
  pathname,
  searchParams,
  disabled,
  onNavigateHref,
}: {
  group: NavGroupConfig;
  pathname: string;
  searchParams: URLSearchParams;
  disabled: boolean;
  onNavigateHref: (href: string) => void;
}) {
  const t = useTranslations();

  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, href: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    e.preventDefault();
    onNavigateHref(href);
  };

  if (group.href) {
    const active = isNavGroupActive(group, pathname, searchParams);
    const targetHref = disabled ? '/account/change-password' : group.href;
    return (
      <div className="py-1">
        <Link
          href={targetHref}
          onClick={(e) => handleLinkClick(e, targetHref)}
          aria-current={active ? 'page' : undefined}
          aria-disabled={disabled || undefined}
          className={cn(
            'flex max-xl:min-h-[44px] items-center rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-base)] font-medium transition-colors',
            disabled && 'pointer-events-none opacity-50',
            active
              ? 'bg-[var(--color-brand-50)] text-[var(--color-brand-700)] font-semibold'
              : 'text-[var(--color-text)] hover:bg-[var(--color-surface-hover)]',
          )}
        >
          {t(group.labelKey)}
        </Link>
      </div>
    );
  }

  return (
    <div className="py-1.5">
      <div className="px-3 pb-1 text-xs font-semibold uppercase tracking-wider text-[var(--color-text-muted)]">
        {t(group.labelKey)}
      </div>
      <div className="flex flex-col gap-0.5">
        {(group.items ?? []).map((item) => {
          const itemActive = isNavItemActive(item, pathname, searchParams);
          const targetHref = disabled ? '/account/change-password' : item.href;
          return (
            <Link
              key={item.id}
              href={targetHref}
              onClick={(e) => handleLinkClick(e, targetHref)}
              aria-current={itemActive ? 'page' : undefined}
              aria-disabled={disabled || undefined}
              className={cn(
                'flex max-xl:min-h-[44px] items-center rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-base)] transition-colors',
                disabled && 'pointer-events-none opacity-50',
                itemActive
                  ? 'bg-[var(--color-brand-50)] font-semibold text-[var(--color-brand-700)]'
                  : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text)]',
              )}
            >
              {t(item.labelKey)}
            </Link>
          );
        })}
      </div>
    </div>
  );
}

function AppShellInner({
  user,
  children,
}: {
  user: CurrentUser;
  children: React.ReactNode;
}) {
  const t = useTranslations();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const logout = useLogout();
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const navGroups = getVisibleNavGroups();

  // Warm up master catalog once the staff member has an active non-forced session.
  useCatalog({ enabled: !user.mustChangePassword });

  const handleLogout = async () => {
    try {
      await logout.mutateAsync();
    } catch {
      // Clear local session regardless of network response
    } finally {
      setDrawerOpen(false);
      router.replace('/login');
    }
  };

  return (
    <PortalSyncProvider enabled={!user.mustChangePassword}>
      <div className="flex min-h-screen flex-col bg-[var(--color-bg)]">
      <header className="sticky top-0 z-[var(--z-sticky)] border-b border-[var(--color-border)] bg-[var(--color-surface)] shadow-[var(--shadow-xs)]">
        <div className="h-1 bg-[var(--color-brand)]" aria-hidden="true" />
        <div className="mx-auto flex h-12 max-xl:min-h-[56px] max-w-[1600px] items-center justify-between gap-3 px-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <IconButton
              aria-label={t('nav.openMenu')}
              icon={<Menu className="h-5 w-5" />}
              variant="ghost"
              size="md"
              className="xl:hidden"
              data-testid="mobile-menu-trigger"
              onClick={() => setDrawerOpen(true)}
            />

            <Link
              href={user.mustChangePassword ? '/account/change-password' : '/frontdesk'}
              className="flex max-xl:min-h-[44px] min-w-0 items-center gap-2 rounded-[var(--radius-sm)] py-1 pr-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)]"
            >
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--color-brand)] text-white shadow-[var(--shadow-xs)]">
                <Building2 className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="truncate text-[var(--text-sm)] sm:text-[var(--text-md)] font-bold tracking-tight text-[var(--color-text)]">
                {t('app.hotelName')}
              </span>
            </Link>

            <div className="hidden xl:block h-5 w-px bg-[var(--color-border)] mx-1" aria-hidden="true" />

            <DesktopNav
              groups={navGroups}
              pathname={pathname}
              searchParams={searchParams}
              disabled={user.mustChangePassword}
            />
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <PortalSyncHeaderIndicator disabled={user.mustChangePassword} />

            <LanguageSwitcher />

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  size="md"
                  className="px-1.5 sm:px-2.5"
                  data-testid="user-menu-trigger"
                  leftIcon={<UserAvatarInitial fullName={user.fullName} />}
                  rightIcon={
                    <ChevronDown
                      className="h-3.5 w-3.5 text-[var(--color-text-muted)]"
                      aria-hidden="true"
                    />
                  }
                >
                  <span className="hidden sm:inline max-w-[9rem] truncate font-medium">
                    {user.fullName}
                  </span>
                  <span className="sr-only sm:hidden">{t('nav.userMenuLabel')}</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-[13rem]">
                <DropdownMenuLabel className="flex items-center gap-2 py-1.5">
                  <UserIcon className="h-3.5 w-3.5 text-[var(--color-text-muted)]" aria-hidden="true" />
                  <div className="flex flex-col">
                    <span className="text-[var(--text-sm)] font-semibold text-[var(--color-text)]">
                      {user.fullName}
                    </span>
                    <span className="font-[var(--font-mono)] text-[11px] font-normal text-[var(--color-text-muted)]">
                      @{user.username}
                    </span>
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link href="/account/change-password" className="w-full">
                    <KeyRound className="h-4 w-4 text-[var(--color-text-muted)]" aria-hidden="true" />
                    <span>{t('nav.changePassword')}</span>
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  destructive
                  disabled={logout.isPending}
                  onSelect={() => {
                    void handleLogout();
                  }}
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  <span>{logout.isPending ? t('nav.loggingOut') : t('nav.logout')}</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>

      <Drawer open={drawerOpen} onOpenChange={setDrawerOpen}>
        <DrawerContent side="left" size="sm" closeLabel={t('nav.closeMenu')}>
          <DrawerHeader>
            <DrawerTitle className="flex items-center gap-2 text-[var(--text-md)]">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--color-brand)] text-white">
                <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <span>{t('app.hotelName')}</span>
            </DrawerTitle>
          </DrawerHeader>
          <DrawerBody className="divide-y divide-[var(--color-border-subtle)] px-2 py-2">
            {navGroups.map((group) => (
              <MobileNavGroup
                key={group.id}
                group={group}
                pathname={pathname}
                searchParams={searchParams}
                disabled={user.mustChangePassword}
                onNavigateHref={(href) => {
                  setDrawerOpen(false);
                  router.push(href);
                }}
              />
            ))}
          </DrawerBody>
        </DrawerContent>
      </Drawer>

      {user.mustChangePassword ? (
        <div
          role="status"
          className="border-b border-[var(--color-warning-200)] bg-[var(--color-warning-50)] px-4 py-2 text-[var(--text-sm)] font-medium text-[var(--color-warning-700)]"
        >
          <div className="mx-auto flex max-w-[1600px] items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('nav.mustChangePasswordNotice')}</span>
          </div>
        </div>
      ) : null}

      <main className="flex-1">{children}</main>
      </div>
    </PortalSyncProvider>
  );
}

export function AppShell({
  user,
  children,
}: {
  user: CurrentUser;
  children: React.ReactNode;
}) {
  return (
    <React.Suspense fallback={<div className="min-h-screen bg-[var(--color-bg)]" />}>
      <AppShellInner user={user}>{children}</AppShellInner>
    </React.Suspense>
  );
}
