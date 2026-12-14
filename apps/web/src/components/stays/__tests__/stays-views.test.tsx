import * as React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { Toaster, TooltipProvider } from '@tpn/ui';
import { CheckInListView } from '@/components/stays/checkin-list-view';
import { CheckOutListView } from '@/components/stays/checkout-list-view';
import { LocaleProvider } from '@/i18n/locale-provider';
import { createAppQueryClient } from '@/lib/api';
import { server } from '@/mocks/node';
import { resetMockState } from '@/mocks/state';

function wrapStayView(ui: React.ReactNode) {
  const queryClient = createAppQueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <LocaleProvider initialLocale="vi">
        <TooltipProvider delayDuration={0}>
          {ui}
          <Toaster />
        </TooltipProvider>
      </LocaleProvider>
    </QueryClientProvider>,
  );
}

describe('CheckInListView & CheckOutListView (FE-06)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetMockState({ authenticatedAs: 'minh' });
  });

  it('rolls back bulk check-in when one room misses F12 fields, and succeeds for 2 valid rooms', async () => {
    const user = userEvent.setup();
    wrapStayView(<CheckInListView />);

    await screen.findByText('W032103');
    expect(screen.getByText('W032104')).toBeInTheDocument();

    // Select 204 (valid F12) + 205 (missing F12)
    await user.click(
      screen.getByRole('checkbox', { name: /00000000-0101-4000-8000-000000000004/ }),
    );
    await user.click(
      screen.getByRole('checkbox', { name: /00000000-0101-4000-8000-000000000005/ }),
    );
    await user.click(screen.getByTestId('bulk-checkin-submit'));

    const banner = await screen.findByTestId('checkin-error-banner');
    expect(banner).toHaveTextContent('205');
    expect(banner).toHaveTextContent('W032104');
    expect(banner).toHaveTextContent('Số CCCD/Hộ chiếu');
    expect(banner).toHaveTextContent('Địa chỉ chi tiết');
    expect(screen.getByTestId('go-to-guests-missing-link')).toHaveAttribute(
      'href',
      '/reservations/00000000-0201-4000-8000-000000000005?tab=guests&roomId=00000000-0101-4000-8000-000000000005',
    );

    // Whole batch was rolled back -> W032103 (204) is still pending in list
    expect(screen.getByText('W032103')).toBeInTheDocument();

    // Deselect 204 & 205, select 2 group rooms of B000042 (405 & 406) -> succeeds
    await user.click(
      screen.getByRole('checkbox', { name: /00000000-0101-4000-8000-000000000004/ }),
    );
    await user.click(
      screen.getByRole('checkbox', { name: /00000000-0101-4000-8000-000000000005/ }),
    );
    await user.click(
      screen.getByRole('checkbox', { name: /00000000-0101-4000-8000-00000000000c/ }),
    );
    await user.click(
      screen.getByRole('checkbox', { name: /00000000-0101-4000-8000-00000000000d/ }),
    );
    await user.click(screen.getByTestId('bulk-checkin-submit'));

    await waitFor(() => {
      expect(screen.queryByTestId('checkin-row-btn-00000000-0101-4000-8000-00000000000c')).not.toBeInTheDocument();
      expect(screen.queryByTestId('checkin-row-btn-00000000-0101-4000-8000-00000000000d')).not.toBeInTheDocument();
    });
  }, 15_000);

  it('reverts same-day check-in with confirm dialog and shows dirty warning on re-check-in', async () => {
    const user = userEvent.setup();
    wrapStayView(<CheckInListView />);

    // Check in W032103 (room 204)
    const ciBtn = await screen.findByTestId('checkin-row-btn-00000000-0101-4000-8000-000000000004');
    await user.click(ciBtn);
    await waitFor(() => {
      expect(
        screen.queryByTestId('checkin-row-btn-00000000-0101-4000-8000-000000000004'),
      ).not.toBeInTheDocument();
    });

    // Switch mode to Checked in today -> revert room 204 via confirm dialog
    await user.click(screen.getByRole('combobox', { name: /Chế độ hiển thị/ }));
    await user.click(screen.getByRole('option', { name: /Đã check-in hôm nay/ }));

    const revertBtn = await screen.findByTestId(
      'revert-checkin-row-btn-00000000-0101-4000-8000-000000000004',
    );
    await user.click(revertBtn);

    const confirmDialog = await screen.findByTestId('stay-restore-confirm-dialog');
    expect(confirmDialog).toHaveTextContent('204');
    await user.click(within(confirmDialog).getByTestId('stay-restore-confirm'));

    await waitFor(() => {
      expect(
        screen.queryByTestId('revert-checkin-row-btn-00000000-0101-4000-8000-000000000004'),
      ).not.toBeInTheDocument();
    });

    // Switch back to Pending -> room 204 is now DIRTY -> clicking Check-in opens DirtyRoomWarningDialog
    await user.click(screen.getByRole('combobox', { name: /Chế độ hiển thị/ }));
    await user.click(screen.getByRole('option', { name: /Chờ check-in/ }));

    const ciAgainBtn = await screen.findByTestId(
      'checkin-row-btn-00000000-0101-4000-8000-000000000004',
    );
    await user.click(ciAgainBtn);

    const dirtyDialog = await screen.findByTestId('dirty-room-warning-dialog');
    expect(dirtyDialog).toHaveTextContent('204');
    await user.click(within(dirtyDialog).getByTestId('dirty-warning-confirm'));

    await waitFor(() => {
      expect(
        screen.queryByTestId('checkin-row-btn-00000000-0101-4000-8000-000000000004'),
      ).not.toBeInTheDocument();
    });
  }, 15_000);

  it('blocks checkout with unpaid balance, supports multi-checkout and same-day restore confirm', async () => {
    const user = userEvent.setup();
    wrapStayView(<CheckOutListView />);

    await screen.findByText('W032109');
    expect(screen.getByText('W032101')).toBeInTheDocument();
    expect(screen.getByText('W032102')).toBeInTheDocument();

    // Attempt checkout on unpaid room 601 (W032109) -> blocked with balance + payment link
    await user.click(screen.getByTestId('checkout-row-btn-00000000-0101-4000-8000-000000000012'));

    const banner = await screen.findByTestId('checkout-error-banner');
    expect(banner).toHaveTextContent('601');
    expect(banner).toHaveTextContent('W032109');
    expect(banner).toHaveTextContent('34.650.000 ₫');
    expect(screen.getByTestId('checkout-payment-link')).toHaveAttribute(
      'href',
      '/payments/00000000-0201-4000-8000-000000000010',
    );

    // Multi-select W032101 (202) and W032102 (203) -> both 0 balance -> bulk checkout succeeds
    await user.click(
      screen.getByRole('checkbox', { name: /00000000-0101-4000-8000-000000000002/ }),
    );
    await user.click(
      screen.getByRole('checkbox', { name: /00000000-0101-4000-8000-000000000003/ }),
    );
    await user.click(screen.getByTestId('bulk-checkout-submit'));

    await waitFor(() => {
      expect(screen.queryByText('W032101')).not.toBeInTheDocument();
      expect(screen.queryByText('W032102')).not.toBeInTheDocument();
    });

    // Switch to Checked out mode -> restore W032108 (502) via confirm dialog
    await user.click(screen.getByRole('combobox', { name: /Bộ lọc trạng thái/ }));
    await user.click(screen.getByRole('option', { name: /Đã check-out/ }));

    const restoreBtn = await screen.findByTestId(
      'restore-checkin-row-btn-00000000-0101-4000-8000-000000000010',
    );
    await user.click(restoreBtn);

    const confirmDialog = await screen.findByTestId('stay-restore-confirm-dialog');
    expect(confirmDialog).toHaveTextContent('502');
    await user.click(within(confirmDialog).getByTestId('stay-restore-confirm'));

    await waitFor(() => {
      expect(
        screen.queryByTestId('restore-checkin-row-btn-00000000-0101-4000-8000-000000000010'),
      ).not.toBeInTheDocument();
    });
  }, 15_000);

  it('loads check-in and check-out feeds with a single GET /stays request and zero N+1 reservation detail fetches', async () => {
    const requestedUrls: string[] = [];
    const listener = ({ request }: { request: Request }) => {
      requestedUrls.push(new URL(request.url).pathname);
    };
    server.events.on('request:start', listener);

    try {
      const ciView = wrapStayView(<CheckInListView />);
      await screen.findByText('W032103');
      ciView.unmount();

      const ciStaysRequests = requestedUrls.filter((u) => u === '/api/v1/stays');
      const ciDetailRequests = requestedUrls.filter((u) => /^\/api\/v1\/reservations\/[^/]+$/.test(u));
      expect(ciStaysRequests).toHaveLength(1);
      expect(ciDetailRequests).toHaveLength(0);

      requestedUrls.length = 0;

      const coView = wrapStayView(<CheckOutListView />);
      await screen.findByText('W032109');
      coView.unmount();

      const coStaysRequests = requestedUrls.filter((u) => u === '/api/v1/stays');
      const coDetailRequests = requestedUrls.filter((u) => /^\/api\/v1\/reservations\/[^/]+$/.test(u));
      expect(coStaysRequests).toHaveLength(1);
      expect(coDetailRequests).toHaveLength(0);
    } finally {
      server.events.removeListener('request:start', listener);
    }
  }, 15_000);
});
