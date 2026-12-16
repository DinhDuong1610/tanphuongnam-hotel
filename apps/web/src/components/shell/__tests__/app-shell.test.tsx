import * as React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CurrentUser } from '@tpn/contracts';
import { TooltipProvider } from '@tpn/ui';
import { AppShell } from '@/components/shell/app-shell';
import { LocaleProvider } from '@/i18n/locale-provider';
import { createAppQueryClient } from '@/lib/api';

vi.mock('next/navigation', () => ({
  usePathname: () => '/frontdesk',
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

const MOCK_USER: CurrentUser = {
  id: '00000000-0000-4000-8000-000000000001',
  username: 'minh',
  fullName: 'Minh',
  mustChangePassword: false,
};

function renderShell() {
  const queryClient = createAppQueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <LocaleProvider initialLocale="vi">
        <TooltipProvider delayDuration={0}>
          <AppShell user={MOCK_USER}>
            <div>shell-body</div>
          </AppShell>
        </TooltipProvider>
      </LocaleProvider>
    </QueryClientProvider>,
  );
}

describe('AppShell navigation feature flags', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('hides residence and invoices nav items when flags are off (default)', async () => {
    const user = userEvent.setup();
    vi.stubEnv('NEXT_PUBLIC_FEATURE_RESIDENCE', '');
    vi.stubEnv('NEXT_PUBLIC_FEATURE_INVOICES', '');

    renderShell();

    const desktopNav = await screen.findByRole('navigation');
    expect(within(desktopNav).getByRole('link', { name: 'Báo cáo' })).toBeInTheDocument();
    expect(within(desktopNav).queryByRole('link', { name: 'Khai báo lưu trú' })).not.toBeInTheDocument();
    expect(screen.getByTestId('portal-sync-header-indicator')).toHaveAttribute(
      'href',
      '/residence/portal-sync',
    );

    // "Khai báo lưu trú" dropdown exposes "Đồng bộ cổng khai báo" even when residence flag is off,
    // while hiding the flagged "/residence" link.
    await user.click(within(desktopNav).getByRole('button', { name: 'Khai báo lưu trú' }));
    expect(await screen.findByRole('menuitem', { name: 'Đồng bộ cổng khai báo' })).toHaveAttribute(
      'href',
      '/residence/portal-sync',
    );
    expect(screen.queryByRole('menuitem', { name: 'Khai báo lưu trú' })).not.toBeInTheDocument();
    await user.keyboard('{Escape}');

    // Open "Quản lý thanh toán" dropdown in desktop nav
    await user.click(within(desktopNav).getByRole('button', { name: 'Quản lý thanh toán' }));
    expect(await screen.findByRole('menuitem', { name: 'Đặt cọc' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Phiếu chi' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Danh sách thanh toán' })).not.toBeInTheDocument();
    await user.keyboard('{Escape}');

    // Open mobile drawer and verify both hidden there too, while portal sync remains visible
    await user.click(screen.getByTestId('mobile-menu-trigger'));
    const drawer = await screen.findByRole('dialog');
    expect(within(drawer).getByRole('link', { name: 'Đặt cọc' })).toBeInTheDocument();
    expect(within(drawer).getByRole('link', { name: 'Phiếu chi' })).toBeInTheDocument();
    expect(within(drawer).getByRole('link', { name: 'Đồng bộ cổng khai báo' })).toHaveAttribute(
      'href',
      '/residence/portal-sync',
    );
    expect(within(drawer).getByRole('link', { name: 'Báo cáo' })).toBeInTheDocument();
    expect(within(drawer).queryByRole('link', { name: 'Khai báo lưu trú' })).not.toBeInTheDocument();
    expect(within(drawer).queryByRole('link', { name: 'Danh sách thanh toán' })).not.toBeInTheDocument();
  });

  it('shows residence and invoices nav items when both flags are "enabled"', async () => {
    const user = userEvent.setup();
    vi.stubEnv('NEXT_PUBLIC_FEATURE_RESIDENCE', 'enabled');
    vi.stubEnv('NEXT_PUBLIC_FEATURE_INVOICES', 'enabled');

    renderShell();

    const desktopNav = await screen.findByRole('navigation');
    await user.click(within(desktopNav).getByRole('button', { name: 'Khai báo lưu trú' }));
    const residenceItem = await screen.findByRole('menuitem', { name: 'Khai báo lưu trú' });
    expect(residenceItem).toHaveAttribute('href', '/residence');
    expect(screen.getByRole('menuitem', { name: 'Đồng bộ cổng khai báo' })).toHaveAttribute(
      'href',
      '/residence/portal-sync',
    );
    await user.keyboard('{Escape}');

    await user.click(within(desktopNav).getByRole('button', { name: 'Quản lý thanh toán' }));
    const invoicesItem = await screen.findByRole('menuitem', { name: 'Danh sách thanh toán' });
    expect(invoicesItem).toHaveAttribute('href', '/invoices');
    await user.keyboard('{Escape}');

    await user.click(screen.getByTestId('mobile-menu-trigger'));
    const drawer = await screen.findByRole('dialog');
    expect(within(drawer).getByRole('link', { name: 'Khai báo lưu trú' })).toHaveAttribute(
      'href',
      '/residence',
    );
    expect(within(drawer).getByRole('link', { name: 'Đồng bộ cổng khai báo' })).toHaveAttribute(
      'href',
      '/residence/portal-sync',
    );
    expect(within(drawer).getByRole('link', { name: 'Danh sách thanh toán' })).toHaveAttribute(
      'href',
      '/invoices',
    );
  });
});
