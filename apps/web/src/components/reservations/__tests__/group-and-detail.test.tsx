import * as React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CreateGroupReservationRequest } from '@tpn/contracts';
import { Toaster, TooltipProvider, addDaysIso, formatDisplayDate, todayHotelIso } from '@tpn/ui';
import { GroupReservationForm } from '@/components/reservations/group-reservation-form';
import { ReservationDetailView } from '@/components/reservations/reservation-detail-view';
import { LocaleProvider } from '@/i18n/locale-provider';
import { createAppQueryClient } from '@/lib/api';
import { mockCatalog } from '@/mocks/data/catalog';
import { server } from '@/mocks/node';
import { resetMockState, setActiveMockUser } from '@/mocks/state';

const mockPush = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: mockPush }),
}));

function wrapUi(children: React.ReactNode) {
  const queryClient = createAppQueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <LocaleProvider initialLocale="vi">
        <TooltipProvider delayDuration={0}>
          {children}
          <Toaster />
        </TooltipProvider>
      </LocaleProvider>
    </QueryClientProvider>,
  );
}

describe('GroupReservationForm & ReservationDetailView (FE-05)', () => {
  const today = todayHotelIso();
  const fromDate = addDaysIso(today, 2);
  const toDate = addDaysIso(today, 4);

  beforeEach(() => {
    mockPush.mockReset();
    window.localStorage.clear();
    resetMockState({ authenticatedAs: 'minh' });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('creates a group reservation with 2 room class lines and redirects to /frontdesk with B-code toast', async () => {
    const user = userEvent.setup();
    const onNavigate = vi.fn();
    let capturedBody: unknown = null;

    server.use(
      http.post(/\/api\/v1\/reservations\/group$/, async ({ request }) => {
        capturedBody = await request.json();
        return HttpResponse.json(
          {
            id: '00000000-0511-4000-8000-000000000099',
            code: 'B000044',
            kind: 'GROUP',
            createdAt: `${today}T10:10:00+07:00`,
            createdBy: 'Minh',
            companyId: null,
            contactId: null,
            customerTypeId: null,
            marketId: null,
            provinceId: null,
            salePlaceId: null,
            bookerName: null,
            bookerPhone: null,
            bookerEmail: null,
            fax: null,
            groupCode: 'B000044',
            groupName: 'Đoàn Đà Nẵng 2026',
            otaRef: null,
            paymentMethodId: mockCatalog.paymentMethods[0]!.id,
            currency: 'VND',
            exchangeRate: 1,
            companyPaysRoom: false,
            companyPaysService: false,
            hidePriceOnInvoice: false,
            showGuestName: false,
            confirmed: true,
            note: null,
            rooms: [],
          },
          { status: 201 },
        );
      }),
    );

    wrapUi(
      <GroupReservationForm
        initialFrom={fromDate}
        initialTo={toDate}
        onNavigate={onNavigate}
      />,
    );

    const groupInput = await screen.findByTestId('group-name-input');
    await user.type(groupInput, 'Đoàn Đà Nẵng 2026');

    // Switch to Tab Chọn phòng and add 2nd room class line
    await user.click(screen.getByTestId('group-tab-rooms'));
    await user.click(screen.getByTestId('add-group-line-button'));

    expect(screen.getByTestId('group-line-0')).toBeInTheDocument();
    expect(screen.getByTestId('group-line-1')).toBeInTheDocument();
    expect(screen.getByTestId('group-summary-total-rooms')).toHaveTextContent('2');

    // Increment line 0 quantity to 2 -> total rooms = 3
    const line0 = screen.getByTestId('group-line-0');
    await user.click(within(line0).getAllByRole('button', { name: 'Tăng' })[0]!);
    expect(screen.getByTestId('group-summary-total-rooms')).toHaveTextContent('3');

    await user.click(screen.getByTestId('group-flag-confirmed'));
    await user.click(screen.getByTestId('submit-group-reservation'));

    await waitFor(
      () => {
        expect(onNavigate).toHaveBeenCalledWith('/frontdesk');
      },
      { timeout: 5000 },
    );

    const parsed = CreateGroupReservationRequest.parse(capturedBody);
    expect(parsed.groupName).toBe('Đoàn Đà Nẵng 2026');
    expect(parsed.lines).toHaveLength(2);
    expect(parsed.lines[0]?.quantity).toBe(2);
    expect(await screen.findByText('Tạo đặt đoàn B000044 thành công')).toBeVisible();
  }, 15_000);

  it('renders unassigned group detail, handles 409 ROOM_OVERLAP safely, and auto-assigns all rooms', async () => {
    const user = userEvent.setup();
    setActiveMockUser('minh');

    // B000043 seeded unassigned group (2 DLXFAM rooms)
    wrapUi(
      <ReservationDetailView
        reservationId="00000000-0202-4000-8000-000000000002"
        initialTab="assign"
      />,
    );

    await screen.findByTestId('auto-assign-button');
    expect(screen.getByTestId('detail-unassigned-badge')).toHaveTextContent('2');

    // First test 409 ROOM_OVERLAP on manual assign without crashing
    server.use(
      http.post(/\/api\/v1\/reservations\/[^/]+\/rooms\/[^/]+\/assign$/, () =>
        HttpResponse.json(
          {
            code: 'ROOM_OVERLAP',
            message: 'Phòng 205 bị trùng lịch với đặt phòng W032104.',
          },
          { status: 409 },
        ),
      ),
    );

    const row0 = screen.getByTestId('assign-row-00000000-0102-4000-8000-000000000002');
    const selectTrigger = within(row0).getByRole('combobox');
    await user.click(selectTrigger);
    const listbox = await screen.findByRole('listbox');
    await user.click(within(listbox).getAllByRole('option')[0]!);
    await user.click(screen.getByTestId('assign-submit-0'));

    await waitFor(() => {
      expect(screen.getByTestId('assign-error-banner')).toHaveTextContent(
        'Phòng 205 bị trùng lịch với đặt phòng W032104.',
      );
    });

    // Restore handlers and click Auto-assign -> assigns all 2 rooms
    server.resetHandlers();
    setActiveMockUser('minh');
    await user.click(screen.getByTestId('auto-assign-button'));

    await waitFor(() => {
      expect(screen.getByTestId('all-assigned-banner')).toBeVisible();
    });
    expect(screen.queryByTestId('detail-unassigned-badge')).not.toBeInTheDocument();
  }, 15_000);

  it('shows 422 missing F12 fields on check-in and jumps to highlighted Guest tab, and checks in/out valid rooms', async () => {
    vi.stubEnv('NEXT_PUBLIC_FEATURE_RESIDENCE', 'enabled');
    const user = userEvent.setup();
    setActiveMockUser('minh');

    // W032104 has incomplete F12 (missing idNumber, addressLine, etc.)
    const { unmount } = wrapUi(
      <ReservationDetailView
        reservationId="00000000-0201-4000-8000-000000000005"
        initialTab="stay"
      />,
    );

    const checkinBtn = await screen.findByTestId('room-checkin-0');
    await user.click(checkinBtn);

    const errorBanner = await screen.findByTestId('stay-error-banner');
    expect(errorBanner).toHaveTextContent('Thiếu thông tin khách bắt buộc.');
    expect(errorBanner).toHaveTextContent('Số CCCD/Hộ chiếu');
    expect(errorBanner).toHaveTextContent('Địa chỉ chi tiết');

    await user.click(screen.getByTestId('go-to-guests-missing-btn'));
    expect(await screen.findByTestId('guest-id-number-0')).toHaveAttribute('aria-invalid', 'true');
    unmount();

    // W032103 has complete F12 -> check-in succeeds & transitions to IN_HOUSE
    wrapUi(
      <ReservationDetailView
        reservationId="00000000-0201-4000-8000-000000000004"
        initialTab="stay"
      />,
    );

    await user.click(await screen.findByTestId('room-checkin-0'));
    await waitFor(() => {
      expect(screen.getByTestId('room-status-badge-0')).toHaveTextContent('Đang ở');
    });
  }, 15_000);

  it('edits CONFIRMED room dates & adults with re-quote preview, warns on class change, and handles 409 overlap', async () => {
    const user = userEvent.setup();
    setActiveMockUser('minh');

    // W032103: CONFIRMED, room 204 (SUIKIN), dt(0) -> dt(3) (3 nights @ 1.290.000 = 3.870.000)
    wrapUi(<ReservationDetailView reservationId="00000000-0201-4000-8000-000000000004" />);

    await user.click(await screen.findByTestId('overview-edit-room-0'));
    const dialog = await screen.findByTestId('edit-room-dialog');

    // Invalid interval (departure before arrival) shows validation alert on submit
    const depDateInput = within(dialog).getByLabelText(/Ngày đi/);
    await user.clear(depDateInput);
    await user.type(depDateInput, formatDisplayDate(addDaysIso(today, -1)));
    await user.click(within(dialog).getByTestId('edit-room-submit'));
    expect(await within(dialog).findByTestId('edit-room-error')).toHaveTextContent(
      'Ngày giờ trả phòng phải sau ngày giờ nhận phòng.',
    );

    // Valid extended departure: dt(4) -> 4 nights @ 1.290.000 = 5.160.000
    await user.clear(depDateInput);
    await user.type(depDateInput, formatDisplayDate(addDaysIso(today, 4)));
    await waitFor(() => {
      expect(within(dialog).getByTestId('edit-room-new-total')).toHaveTextContent('5.160.000 ₫');
    });

    // Selecting different room class on an assigned room triggers warning banner with hint and blocks Save, then revert back to SUIKIN
    const suikinId = mockCatalog.roomClasses.find((rc) => rc.code === 'SUIKIN')!.id;
    const kindbId = mockCatalog.roomClasses.find((rc) => rc.code === 'KINDB')!.id;
    await user.click(within(dialog).getByRole('combobox', { name: /Hạng phòng/ }));
    await user.click(screen.getByRole('option', { name: /KINDB/ }));
    const classWarning = await within(dialog).findByTestId('edit-room-class-warning');
    expect(classWarning).toHaveTextContent('Chuyển phòng hoặc bỏ gán trước');
    expect(within(dialog).getByTestId('edit-room-submit')).toBeDisabled();
    expect(kindbId).not.toBe(suikinId);

    await user.click(within(dialog).getByRole('combobox', { name: /Hạng phòng/ }));
    await user.click(screen.getByRole('option', { name: /SUIKIN/ }));
    expect(within(dialog).getByTestId('edit-room-submit')).toBeEnabled();

    // Simulate 409 ROOM_OVERLAP once -> displays formatted conflict message
    server.use(
      http.patch(/\/api\/v1\/reservation-rooms\/[^/]+$/, () =>
        HttpResponse.json(
          { code: 'ROOM_OVERLAP', message: 'Room overlap' },
          { status: 409 },
        ),
      ),
    );
    await user.click(within(dialog).getByTestId('edit-room-submit'));
    expect(await within(dialog).findByTestId('edit-room-error')).toHaveTextContent(
      'Phòng đã có đặt chỗ trùng lịch trong khoảng thời gian này.',
    );

    // Restore handler, increment adults, and save cleanly
    server.resetHandlers();
    setActiveMockUser('minh');
    await user.click(within(dialog).getAllByRole('button', { name: 'Tăng' })[0]!);
    await user.click(within(dialog).getByTestId('edit-room-submit'));

    await waitFor(() => {
      expect(screen.queryByTestId('edit-room-dialog')).not.toBeInTheDocument();
    });
    expect((await screen.findAllByText('5.160.000 ₫')).length).toBeGreaterThanOrEqual(1);
  }, 20_000);

  it('locks date/class/occupancy editing for IN_HOUSE rooms and edits unassigned group room class', async () => {
    const user = userEvent.setup();
    setActiveMockUser('minh');

    // W032101: IN_HOUSE -> controls locked + hint displayed
    const { unmount } = wrapUi(
      <ReservationDetailView reservationId="00000000-0201-4000-8000-000000000002" />,
    );
    await user.click(await screen.findByTestId('overview-edit-room-0'));
    const inHouseDialog = await screen.findByTestId('edit-room-dialog');

    expect(within(inHouseDialog).getByTestId('edit-room-inhouse-lock')).toHaveTextContent(
      'dùng Chuyển phòng / Đổi giá từ ngày',
    );
    expect(within(inHouseDialog).getByLabelText(/Ngày đến/)).toBeDisabled();
    expect(within(inHouseDialog).getByLabelText(/Ngày đi/)).toBeDisabled();
    expect(within(inHouseDialog).getByRole('combobox', { name: /Hạng phòng/ })).toBeDisabled();
    expect(within(inHouseDialog).getByTestId('edit-room-submit')).toBeDisabled();
    unmount();

    // B000043: unassigned group room -> change class DLXFAM -> SUIKIN
    wrapUi(
      <ReservationDetailView
        reservationId="00000000-0202-4000-8000-000000000002"
        initialTab="stay"
      />,
    );
    await user.click(await screen.findByTestId('room-edit-0'));
    const groupDialog = await screen.findByTestId('edit-room-dialog');
    await user.click(within(groupDialog).getByRole('combobox', { name: /Hạng phòng/ }));
    await user.click(screen.getByRole('option', { name: /SUIKIN/ }));
    expect(within(groupDialog).queryByTestId('edit-room-class-warning')).not.toBeInTheDocument();

    await user.click(within(groupDialog).getByTestId('edit-room-submit'));
    await waitFor(() => {
      expect(screen.queryByTestId('edit-room-dialog')).not.toBeInTheDocument();
    });
    expect(screen.getAllByText('SUIKIN').length).toBeGreaterThanOrEqual(1);

    // Open Registration Card print preview (GET /reservation-rooms/:rid/registration-card HTML)
    await user.click(screen.getByTestId('room-registration-card-0'));
    const regDialog = await screen.findByTestId('registration-card-print-dialog');
    const regFrame = await within(regDialog).findByTestId('registration-card-print-iframe');
    expect(regFrame.getAttribute('srcdoc')).toContain('B000043');
    await user.click(within(regDialog).getByTestId('registration-card-print-dialog-close'));
  }, 20_000);

  it('excludes hidden rooms from reservation room assignment picker', async () => {
    const user = userEvent.setup();
    setActiveMockUser('minh');

    // Mock room 205 (DLXFAM) as hidden in catalog while 207 remains visible
    server.use(
      http.get(/\/api\/v1\/catalog(?:\?.*)?$/, () =>
        HttpResponse.json({
          ...mockCatalog,
          rooms: mockCatalog.rooms.map((r) =>
            r.number === '205' ? { ...r, hidden: true } : r,
          ),
        }),
      ),
    );

    wrapUi(
      <ReservationDetailView
        reservationId="00000000-0202-4000-8000-000000000002"
        initialTab="assign"
      />,
    );

    await screen.findByTestId('auto-assign-button');
    const row0 = screen.getByTestId('assign-row-00000000-0102-4000-8000-000000000002');
    await user.click(within(row0).getByRole('combobox'));
    const listbox = await screen.findByRole('listbox');
    expect(within(listbox).queryByText(/Phòng 205/)).not.toBeInTheDocument();
  }, 15_000);
});
