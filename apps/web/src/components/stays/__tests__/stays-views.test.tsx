import * as React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CreateIndividualReservationRequest } from '@tpn/contracts';
import { Toaster, TooltipProvider, addDaysIso, todayHotelIso } from '@tpn/ui';
import { CheckInListView } from '@/components/stays/checkin-list-view';
import { CheckOutListView } from '@/components/stays/checkout-list-view';
import { LocaleProvider } from '@/i18n/locale-provider';
import { createAppQueryClient } from '@/lib/api';
import { server } from '@/mocks/node';
import {
  computeMockAvailability,
  createMockIndividualReservation,
  createMockInvoice,
  getMockCatalogSnapshot,
  resetMockState,
  updateMockReservationRoom,
} from '@/mocks/state';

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

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('follows BE-14 when residence flag is off: checks in W032104 without F12 fields and blocks missing representative', async () => {
    const user = userEvent.setup();
    updateMockReservationRoom('00000000-0101-4000-8000-000000000004', { guests: [] });
    wrapStayView(<CheckInListView />);

    await screen.findByText('W032103');
    expect(screen.getByText('W032104')).toBeInTheDocument();

    // Room 204 without representative + room 205 (W032104, has representative fullName only) -> rolls back on 204
    await user.click(
      screen.getByRole('checkbox', { name: /00000000-0101-4000-8000-000000000004/ }),
    );
    await user.click(
      screen.getByRole('checkbox', { name: /00000000-0101-4000-8000-000000000005/ }),
    );
    await user.click(screen.getByTestId('bulk-checkin-submit'));

    const banner = await screen.findByTestId('checkin-error-banner');
    expect(banner).toHaveTextContent('Thiếu thông tin khách bắt buộc:');
    expect(banner).not.toHaveTextContent(/khai báo lưu trú|F12/i);
    expect(banner).toHaveTextContent('204');
    expect(banner).toHaveTextContent('W032103');
    expect(banner).toHaveTextContent('Khách đại diện');

    // Deselect 204 -> W032104 (missing F12 residence fields) checks in cleanly with flags off
    await user.click(
      screen.getByRole('checkbox', { name: /00000000-0101-4000-8000-000000000004/ }),
    );
    await user.click(screen.getByTestId('bulk-checkin-submit'));

    await waitFor(() => {
      expect(
        screen.queryByTestId('checkin-row-btn-00000000-0101-4000-8000-000000000005'),
      ).not.toBeInTheDocument();
    });
  }, 15_000);

  it('rolls back bulk check-in when one room misses F12 fields, and succeeds for 2 valid rooms', async () => {
    vi.stubEnv('NEXT_PUBLIC_FEATURE_RESIDENCE', 'enabled');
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
    expect(banner).toHaveTextContent('Các trường khai báo lưu trú (F12) còn thiếu:');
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

  it('warns on negative folio balance ("Khách đã trả thừa X — cần hoàn lại") on /check-out while allowing check-out', async () => {
    const user = userEvent.setup();
    const today = todayHotelIso();
    const tomorrow = addDaysIso(today, 1);
    const cat = getMockCatalogSnapshot();
    const cashMethodId = cat.paymentMethods.find((m) => !m.isDebt)!.id;
    const stdPriceId = cat.priceTypes.find((p) => !p.isFoc)!.id;
    const avail = computeMockAvailability(today, tomorrow);
    const freeIds = new Set(avail.freeRooms.map((r) => r.roomId));
    const freeRoom = cat.rooms.find((r) => !r.isVirtual && freeIds.has(r.id))!;

    const overpaidRes = createMockIndividualReservation(
      CreateIndividualReservationRequest.parse({
        bookerName: 'Khach Tra Thua',
        paymentMethodId: cashMethodId,
        currency: 'VND',
        exchangeRate: 1,
        confirmed: true,
        checkInNow: true,
        room: {
          roomClassId: freeRoom.roomClassId,
          roomId: freeRoom.id,
          priceTypeId: stdPriceId,
          arrivalAt: `${today}T14:00:00+07:00`,
          departureAt: `${tomorrow}T12:00:00+07:00`,
          fixedPrice: true,
          priceVnd: 500_000,
          guests: [
            {
              isRepresentative: true,
              guest: {
                fullName: 'Khach Tra Thua',
                gender: 'MALE',
                isAdult: true,
                dob: '1991-02-02',
                nationalityIso3: 'VNM',
                idType: 'CCCD',
                idNumber: '048091009992',
                addressLine: '2 Le Loi',
                ward: 'Hai Chau 1',
                province: 'Da Nang',
              },
            },
          ],
        },
      }),
      'Minh',
    );
    const overpaidRoomId = overpaidRes.rooms[0]!.id;

    createMockInvoice({
      reservationId: overpaidRes.id,
      wholeGroup: true,
      lines: [],
      transferIds: [],
      payments: [
        {
          currencyCode: 'VND',
          amount: 550_000,
          amountUsd: '0.00',
          exchangeRate: 1,
          paymentMethodId: cashMethodId,
        },
      ],
      deposits: [],
      totalVnd: 500_000,
      receiptType: 'NORMAL',
      printFlags: {
        combineRooms: false,
        groupByPrice: false,
        hidePrice: false,
        multipleCurrencies: false,
        wholeGroup: false,
      },
    });

    wrapStayView(<CheckOutListView />);

    const warningBanner = await screen.findByTestId('checkout-overpayment-warning');
    expect(warningBanner).toHaveTextContent('Khách đã trả thừa 50.000 ₫ — cần hoàn lại');
    expect(screen.getByTestId(`checkout-overpaid-hint-${overpaidRoomId}`)).toHaveTextContent(
      'Hoàn khách 50.000 ₫',
    );

    // Check-out stays allowed and shows completed refund reminder
    await user.click(screen.getByTestId(`checkout-row-btn-${overpaidRoomId}`));
    const completedWarning = await screen.findByTestId('checkout-overpaid-completed-warning');
    expect(completedWarning).toHaveTextContent('Khách đã trả thừa 50.000 ₫ — cần hoàn lại');
    await waitFor(() => {
      expect(screen.queryByTestId(`checkout-row-btn-${overpaidRoomId}`)).not.toBeInTheDocument();
    });
  }, 15_000);
});
