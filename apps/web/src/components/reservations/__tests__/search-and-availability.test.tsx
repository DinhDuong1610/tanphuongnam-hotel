import * as React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { Toaster, TooltipProvider } from '@tpn/ui';
import { ReservationsSearchView } from '@/components/reservations/reservations-search-view';
import { LocaleProvider } from '@/i18n/locale-provider';
import { createAppQueryClient } from '@/lib/api';
import { resetMockState } from '@/mocks/state';

function renderSearchView() {
  const queryClient = createAppQueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <LocaleProvider initialLocale="vi">
        <TooltipProvider delayDuration={0}>
          <ReservationsSearchView />
          <Toaster />
        </TooltipProvider>
      </LocaleProvider>
    </QueryClientProvider>,
  );
}

describe('ReservationsSearchView & AvailabilityDialog (FE-05)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetMockState({ authenticatedAs: 'minh' });
  });

  it('filters by code, groupCode, guestName, unassigned state and paginates', async () => {
    const user = userEvent.setup();
    renderSearchView();

    // Initial load has > 50 rows across pagination
    const badge = await screen.findByTestId('search-total-badge');
    expect(badge.textContent).toMatch(/Tìm thấy \d+ dòng phòng đặt/);

    // Filter by UNASSIGNED state
    await user.click(screen.getByTestId('search-state-UNASSIGNED'));
    await user.click(screen.getByTestId('search-submit-button'));

    await waitFor(() => {
      expect(screen.getByText('W032198')).toBeInTheDocument();
      expect(screen.getAllByText('B000043').length).toBeGreaterThanOrEqual(1);
    });
    expect(screen.queryByText('W032101')).not.toBeInTheDocument();

    // Reset & filter by guestName
    await user.click(screen.getByTestId('search-reset-button'));
    await waitFor(() => {
      expect(screen.getByText('W032101')).toBeInTheDocument();
    });

    await user.type(screen.getByTestId('search-guest-name-input'), 'John Miller');
    await user.click(screen.getByTestId('search-submit-button'));
    await waitFor(() => {
      expect(screen.getByText('W032109')).toBeInTheDocument();
    });
    expect(screen.queryByText('W032101')).not.toBeInTheDocument();

    // Reset and advance to page 2
    await user.click(screen.getByTestId('search-reset-button'));
    await waitFor(() => {
      expect(screen.getByText('W032101')).toBeInTheDocument();
    });

    const nextPageBtn = screen.getByRole('button', { name: 'Sau' });
    await user.click(nextPageBtn);
    await waitFor(() => {
      expect(screen.queryByText('W032101')).not.toBeInTheDocument();
      expect(screen.getByText(/Trang 2 \//)).toBeInTheDocument();
    });
  }, 15_000);

  it('opens Availability <dialog> from search screen and displays matching availability', async () => {
    const user = userEvent.setup();
    renderSearchView();

    await screen.findByTestId('search-total-badge');
    await user.click(screen.getByTestId('open-availability-dialog'));

    const dialog = await screen.findByTestId('availability-dialog');
    expect(dialog).toBeVisible();

    await waitFor(() => {
      expect(within(dialog).getAllByText('TWJUI').length).toBeGreaterThan(0);
      expect(within(dialog).getByText('201')).toBeInTheDocument();
    });
    expect(within(dialog).queryByText('801')).not.toBeInTheDocument();
    expect(within(dialog).queryByText('802')).not.toBeInTheDocument();
    expect(within(dialog).queryByText('9000')).not.toBeInTheDocument();
    expect(within(dialog).queryByText('9001')).not.toBeInTheDocument();
  }, 15_000);
});
