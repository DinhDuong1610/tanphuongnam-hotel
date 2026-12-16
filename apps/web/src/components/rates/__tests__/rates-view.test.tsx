import * as React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Toaster, TooltipProvider } from '@tpn/ui';
import { RatesView } from '@/components/rates/rates-view';
import { LocaleProvider } from '@/i18n/locale-provider';
import { createAppQueryClient } from '@/lib/api';
import { server } from '@/mocks/node';
import { resetMockState } from '@/mocks/state';

function renderRatesView(queryClient = createAppQueryClient()) {
  const rendered = render(
    <QueryClientProvider client={queryClient}>
      <LocaleProvider initialLocale="vi">
        <TooltipProvider delayDuration={0}>
          <RatesView />
          <Toaster />
        </TooltipProvider>
      </LocaleProvider>
    </QueryClientProvider>,
  );
  return { ...rendered, queryClient };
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

  it('lists all rooms grouped by class with visibility switches, toggles optimistically with toast and query invalidation, and rolls back on error', async () => {
    const user = userEvent.setup();
    const { queryClient } = renderRatesView();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

    await screen.findByTestId('room-visibility-section');
    expect(await screen.findByTestId('room-visibility-summary-badge')).toHaveTextContent(
      '40 / 44 phòng hiển thị',
    );
    expect(screen.getByTestId('room-visibility-group-TWJUI')).toBeInTheDocument();
    expect(screen.getByTestId('room-visibility-group-SINGLE')).toBeInTheDocument();
    expect(screen.getByTestId('room-visibility-group-DOOM')).toBeInTheDocument();

    const switch201 = screen.getByTestId('room-visibility-switch-201');
    const switch801 = screen.getByTestId('room-visibility-switch-801');
    const switch9000 = screen.getByTestId('room-visibility-switch-9000');
    expect(switch201).toHaveAttribute('data-state', 'checked');
    expect(switch801).toHaveAttribute('data-state', 'unchecked');
    expect(switch9000).toHaveAttribute('data-state', 'unchecked');

    // Toggle 201 hidden -> calls PATCH /rooms/:id/visibility, shows toast, invalidates catalog/board/availability
    await user.click(switch201);
    expect(await screen.findByText('Đã ẩn phòng 201.')).toBeVisible();
    expect(screen.getByTestId('room-visibility-switch-201')).toHaveAttribute(
      'data-state',
      'unchecked',
    );
    expect(screen.getByTestId('room-visibility-summary-badge')).toHaveTextContent(
      '39 / 44 phòng hiển thị',
    );

    expect(invalidateSpy).toHaveBeenCalledWith(expect.objectContaining({ queryKey: ['catalog'] }));
    expect(invalidateSpy).toHaveBeenCalledWith(
      expect.objectContaining({ queryKey: ['frontdesk', 'board'] }),
    );
    expect(invalidateSpy).toHaveBeenCalledWith(
      expect.objectContaining({ queryKey: ['availability'] }),
    );

    // Toggle 801 visible -> calls PATCH with hidden=false
    await user.click(screen.getByTestId('room-visibility-switch-801'));
    expect(await screen.findByText('Đã bật hiển thị phòng 801.')).toBeVisible();
    expect(screen.getByTestId('room-visibility-switch-801')).toHaveAttribute(
      'data-state',
      'checked',
    );
    expect(screen.getByTestId('room-visibility-summary-badge')).toHaveTextContent(
      '40 / 44 phòng hiển thị',
    );

    // Error rollback
    server.use(
      http.patch(/\/api\/v1\/rooms\/([^/]+)\/visibility$/, () =>
        HttpResponse.json(
          { code: 'INTERNAL_ERROR', message: 'Lỗi lưu trạng thái phòng' },
          { status: 500 },
        ),
      ),
    );
    await user.click(screen.getByTestId('room-visibility-switch-801'));
    expect(await screen.findByText('Lỗi lưu trạng thái phòng')).toBeVisible();
    await waitFor(() => {
      expect(screen.getByTestId('room-visibility-switch-801')).toHaveAttribute(
        'data-state',
        'checked',
      );
    });
  }, 15_000);
});
