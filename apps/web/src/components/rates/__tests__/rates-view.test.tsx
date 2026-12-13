import * as React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { Toaster, TooltipProvider } from '@tpn/ui';
import { RatesView } from '@/components/rates/rates-view';
import { LocaleProvider } from '@/i18n/locale-provider';
import { createAppQueryClient } from '@/lib/api';
import { resetMockState } from '@/mocks/state';

function renderRatesView() {
  const queryClient = createAppQueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <LocaleProvider initialLocale="vi">
        <TooltipProvider delayDuration={0}>
          <RatesView />
          <Toaster />
        </TooltipProvider>
      </LocaleProvider>
    </QueryClientProvider>,
  );
}

describe('RatesView (F10)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetMockState({ authenticatedAs: 'minh' });
  });

  it('renders 9 room classes, cancels edit without persisting, and updates rate upon confirmation', async () => {
    const user = userEvent.setup();
    renderRatesView();

    await screen.findByTestId('rate-row-TWJUI');
    expect(screen.getByTestId('rate-row-DOOM')).toBeInTheDocument();
    expect(screen.getByTestId('rate-vnd-value-TWJUI')).toHaveTextContent('1.090.000 ₫');

    // Edit TWJUI
    await user.click(screen.getByTestId('edit-rate-TWJUI'));
    const vndInput = screen.getByTestId('rate-vnd-input-TWJUI');
    const usdInput = screen.getByTestId('rate-usd-input-TWJUI');
    await user.clear(vndInput);
    await user.type(vndInput, '1150000');
    await user.clear(usdInput);
    await user.type(usdInput, '48.00');

    // Click Save -> confirmation dialog appears; Cancel keeps original value
    await user.click(screen.getByTestId('save-rate-TWJUI'));
    expect(await screen.findByTestId('confirm-rate-dialog')).toBeVisible();
    await user.click(screen.getByTestId('confirm-rate-cancel'));

    await waitFor(() => {
      expect(screen.queryByTestId('confirm-rate-dialog')).not.toBeInTheDocument();
    });
    await user.click(screen.getByTestId('cancel-rate-TWJUI'));
    expect(screen.getByTestId('rate-vnd-value-TWJUI')).toHaveTextContent('1.090.000 ₫');

    // Edit again and confirm -> PATCH updates table
    await user.click(screen.getByTestId('edit-rate-TWJUI'));
    const vndInput2 = screen.getByTestId('rate-vnd-input-TWJUI');
    const usdInput2 = screen.getByTestId('rate-usd-input-TWJUI');
    await user.clear(vndInput2);
    await user.type(vndInput2, '1150000');
    await user.clear(usdInput2);
    await user.type(usdInput2, '48.00');

    await user.click(screen.getByTestId('save-rate-TWJUI'));
    await user.click(await screen.findByTestId('confirm-rate-submit'));

    await waitFor(() => {
      expect(screen.getByTestId('rate-vnd-value-TWJUI')).toHaveTextContent('1.150.000 ₫');
      expect(screen.getByTestId('rate-usd-value-TWJUI')).toHaveTextContent('$48.00');
    });
    expect(await screen.findByText('Đã cập nhật giá hạng TWJUI thành công.')).toBeVisible();
  }, 15_000);
});
