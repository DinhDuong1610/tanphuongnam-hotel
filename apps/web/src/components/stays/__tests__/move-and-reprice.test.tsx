import * as React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import { Toaster, TooltipProvider, formatVnd } from '@tpn/ui';
import { ChangePriceFromDateDialog } from '@/components/stays/change-price-from-date-dialog';
import { MoveRoomDialog } from '@/components/stays/move-room-dialog';
import { calculateRepricePreview } from '@/components/stays/stay-helpers';
import { LocaleProvider } from '@/i18n/locale-provider';
import { createAppQueryClient } from '@/lib/api';
import { mockCatalog } from '@/mocks/data/catalog';
import { server } from '@/mocks/node';
import { getMockReservation, resetMockState } from '@/mocks/state';

function wrapDialog(ui: React.ReactNode) {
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

describe('MoveRoomDialog & ChangePriceFromDateDialog (FE-06)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetMockState({ authenticatedAs: 'minh' });
  });

  it('computes old vs new nightly preview accurately with BigInt rounding', () => {
    // W032103: SUIKIN, 3 nights @ 1.290.000
    const res = getMockReservation('00000000-0201-4000-8000-000000000004');
    const slot = res.rooms[0]!;
    const secondNightDate = slot.roomNights[1]!.stayDate;
    const cbPriceTypeId = mockCatalog.priceTypes.find((p) => p.code === 'CB')!.id;

    const preview = calculateRepricePreview({
      slot,
      priceFromDate: secondNightDate,
      priceTypeId: cbPriceTypeId,
      fixedPrice: true,
      manualPriceVnd: 1_500_000,
      manualPriceUsd: '60.00',
      catalog: mockCatalog,
    });

    expect(preview.nights).toHaveLength(3);
    expect(preview.nights[0]?.updated).toBe(false);
    expect(preview.nights[0]?.newPriceVnd).toBe(1_290_000);
    expect(preview.nights[1]?.updated).toBe(true);
    expect(preview.nights[1]?.newPriceVnd).toBe(1_500_000);
    expect(preview.nights[2]?.updated).toBe(true);
    expect(preview.nights[2]?.newPriceVnd).toBe(1_500_000);
    expect(preview.oldTotalVnd).toBe(3_870_000);
    expect(preview.newTotalVnd).toBe(4_290_000);
    expect(preview.deltaVnd).toBe(420_000);
  });

  it('shows old vs new preview and submits PATCH with priceFromDate', async () => {
    const user = userEvent.setup();
    const res = getMockReservation('00000000-0201-4000-8000-000000000004');
    const slot = res.rooms[0]!;
    const secondNightDate = slot.roomNights[1]!.stayDate;

    let capturedBody: Record<string, unknown> | null = null;
    server.use(
      http.patch(/\/api\/v1\/reservation-rooms\/([^/]+)$/, async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(slot, { status: 200 });
      }),
    );

    const onOpenChange = () => {};
    wrapDialog(
      <ChangePriceFromDateDialog
        open
        onOpenChange={onOpenChange}
        reservationId={res.id}
        slot={slot}
        catalog={mockCatalog}
      />,
    );

    await screen.findByTestId('reprice-from-date-dialog');
    await user.click(screen.getByTestId(`reprice-night-pill-${secondNightDate}`));

    const vndInput = screen.getByTestId('reprice-vnd-input');
    await user.clear(vndInput);
    await user.type(vndInput, '1500000');

    expect(screen.getByTestId('reprice-old-total')).toHaveTextContent(
      `${formatVnd(3_870_000)} ₫`,
    );
    expect(screen.getByTestId('reprice-new-total')).toHaveTextContent(
      `${formatVnd(4_290_000)} ₫`,
    );
    expect(screen.getByTestId('reprice-delta')).toHaveTextContent('+420.000 ₫');

    await user.click(screen.getByTestId('reprice-submit'));
    await waitFor(() => {
      expect(capturedBody).not.toBeNull();
    });
    expect(capturedBody).toMatchObject({
      priceFromDate: secondNightDate,
      fixedPrice: true,
      priceVnd: 1_500_000,
    });
  }, 15_000);

  it('filters vacant rooms only, requires reason for move, and displays clear 409 error', async () => {
    const user = userEvent.setup();
    const res = getMockReservation('00000000-0201-4000-8000-000000000004');
    const slot = res.rooms[0]!; // room 204 SUIKIN

    let reject409 = true;
    server.use(
      http.post(/\/api\/v1\/reservation-rooms\/([^/]+)\/move$/, () => {
        if (reject409) {
          return HttpResponse.json(
            { code: 'CONFLICT', message: 'Dữ liệu đã tồn tại.' },
            { status: 409 },
          );
        }
        return HttpResponse.json({ ...slot, roomNumber: '404' }, { status: 200 });
      }),
    );

    wrapDialog(
      <MoveRoomDialog
        open
        onOpenChange={() => {}}
        reservationId={res.id}
        slot={slot}
        catalog={mockCatalog}
      />,
    );

    await screen.findByTestId('move-room-dialog');

    // Open target room select -> 404 & 504 (SUIKIN vacant) shown; 304/202/203/601 occupied not shown
    await user.click(screen.getByRole('combobox', { name: /Phòng đích/ }));
    const listbox = await screen.findByRole('listbox');
    expect(within(listbox).getByText(/404/)).toBeInTheDocument();
    expect(within(listbox).queryByText(/202/)).not.toBeInTheDocument();
    expect(within(listbox).queryByText(/601/)).not.toBeInTheDocument();

    // Pick 404 and submit without reason -> client validation message
    await user.click(within(listbox).getByText(/404/));
    await user.click(screen.getByTestId('move-room-submit'));
    expect(await screen.findByTestId('move-room-error')).toHaveTextContent(
      'Vui lòng nhập lý do chuyển phòng.',
    );

    // Enter reason -> trigger 409 CONFLICT -> shows clear Vietnamese error mapped from code
    await user.type(screen.getByTestId('move-reason-input'), 'Điều hòa kêu to');
    await user.click(screen.getByTestId('move-room-submit'));
    expect(await screen.findByTestId('move-room-error')).toHaveTextContent(
      'Không thể chuyển phòng vì phòng đích đang có khách ở hoặc bị trùng lịch.',
    );

    // Toggle allow different class -> expands available rooms across classes while excluding hidden rooms (801, 802, 9000, 9001)
    reject409 = false;
    await user.click(screen.getByTestId('move-allow-diff-class'));
    await user.click(screen.getByRole('combobox', { name: /Phòng đích/ }));
    const diffListbox = await screen.findByRole('listbox');
    await waitFor(() => {
      expect(within(diffListbox).getByText(/201 \(TWJUI\)/)).toBeInTheDocument();
    });
    expect(within(diffListbox).queryByText(/801/)).not.toBeInTheDocument();
    expect(within(diffListbox).queryByText(/802/)).not.toBeInTheDocument();
    expect(within(diffListbox).queryByText(/9000/)).not.toBeInTheDocument();
    expect(within(diffListbox).queryByText(/9001/)).not.toBeInTheDocument();
  }, 15_000);
});
