import * as React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CreateIndividualReservationRequest } from '@tpn/contracts';
import { Toaster, TooltipProvider, addDaysIso, todayHotelIso } from '@tpn/ui';
import { IndividualReservationForm } from '@/components/reservations/individual-reservation-form';
import { LocaleProvider } from '@/i18n/locale-provider';
import { createAppQueryClient } from '@/lib/api';
import { mockCatalog } from '@/mocks/data/catalog';
import { server } from '@/mocks/node';
import { setActiveMockUser } from '@/mocks/state';

const mockPush = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: mockPush }),
}));

function renderIndividualForm(props?: {
  initialRoomId?: string | null;
  initialFrom?: string | null;
  initialTo?: string | null;
  onNavigate?: (path: string) => void;
}) {
  const queryClient = createAppQueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <LocaleProvider initialLocale="vi">
        <TooltipProvider delayDuration={0}>
          <IndividualReservationForm
            initialRoomId={props?.initialRoomId}
            initialFrom={props?.initialFrom}
            initialTo={props?.initialTo}
            onNavigate={props?.onNavigate}
          />
          <Toaster />
        </TooltipProvider>
      </LocaleProvider>
    </QueryClientProvider>,
  );
}

describe('IndividualReservationForm component', () => {
  const today = todayHotelIso();
  const fromDate = addDaysIso(today, 1);
  const toDate = addDaysIso(today, 4); // 3 nights
  const room201 = mockCatalog.rooms.find((r) => r.number === '201')!;

  beforeEach(() => {
    mockPush.mockReset();
    window.localStorage.clear();
    setActiveMockUser('minh');
  });

  it('prefills room and dates from query params and recalculates quote when class or dates change', async () => {
    const user = userEvent.setup();
    renderIndividualForm({
      initialRoomId: room201.id,
      initialFrom: fromDate,
      initialTo: toDate,
    });

    // Wait for catalog + availability + quote to settle
    await waitFor(
      () => {
        expect(screen.getByTestId('summary-total-vnd')).toHaveTextContent('3.270.000 ₫');
      },
      { timeout: 5000 },
    );

    expect(screen.getByTestId('stay-nights-badge')).toHaveTextContent('3 đêm');
    expect(screen.getByLabelText(/Hạng phòng/)).toHaveTextContent('TWJUI');
    expect(screen.getByLabelText(/Phòng cụ thể/)).toHaveTextContent('Phòng 201');

    // Change room class to SUTAPT (2.550.000 / night * 3 nights = 7.650.000)
    await user.click(screen.getByLabelText(/Hạng phòng/));
    const listbox = await screen.findByRole('listbox');
    await user.click(within(listbox).getByRole('option', { name: /SUTAPT/ }));

    await waitFor(
      () => {
        expect(screen.getByTestId('summary-total-vnd')).toHaveTextContent('7.650.000 ₫');
      },
      { timeout: 5000 },
    );

    // Change departure date to +1 day (4 nights * 2.550.000 = 10.200.000)
    const nextTo = addDaysIso(toDate, 1);
    const [yyyy, mm, dd] = nextTo.split('-');
    const departureInput = screen.getByLabelText(/Ngày đi/);
    await user.clear(departureInput);
    await user.type(departureInput, `${dd}/${mm}/${yyyy}`);
    fireEvent.blur(departureInput);

    await waitFor(
      () => {
        expect(screen.getByTestId('stay-nights-badge')).toHaveTextContent('4 đêm');
        expect(screen.getByTestId('summary-total-vnd')).toHaveTextContent('10.200.000 ₫');
      },
      { timeout: 5000 },
    );
  }, 15_000);

  it('adds 2 guests (1 searched, 1 manual) with 1 representative, blocks missing representative, and submits to /frontdesk', async () => {
    const user = userEvent.setup();
    const onNavigate = vi.fn();
    let capturedPayload: unknown = null;

    server.use(
      http.post(/\/api\/v1\/reservations\/individual$/, async ({ request }) => {
        capturedPayload = await request.json();
        return HttpResponse.json(
          {
            id: '00000000-0501-4000-8000-000000000777',
            code: 'W032200',
            kind: 'INDIVIDUAL',
            createdAt: `${today}T10:00:00+07:00`,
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
            groupCode: null,
            groupName: null,
            otaRef: null,
            paymentMethodId: mockCatalog.paymentMethods[0]!.id,
            currency: 'VND',
            exchangeRate: 1,
            companyPaysRoom: false,
            companyPaysService: false,
            hidePriceOnInvoice: false,
            showGuestName: true,
            confirmed: false,
            note: null,
            rooms: [],
          },
          { status: 201 },
        );
      }),
    );

    renderIndividualForm({
      initialRoomId: room201.id,
      initialFrom: fromDate,
      initialTo: toDate,
      onNavigate,
    });

    await waitFor(
      () => {
        expect(screen.getByTestId('summary-total-vnd')).toHaveTextContent('3.270.000 ₫');
      },
      { timeout: 5000 },
    );

    // Submitting with 0 guests should block and switch to Guests tab with field error
    await user.click(screen.getByTestId('submit-individual-reservation'));
    await waitFor(
      () => {
        expect(screen.getByTestId('guests-list-error')).toHaveTextContent(
          'Phòng phải có ít nhất 1 khách và 1 khách đại diện.',
        );
      },
      { timeout: 5000 },
    );
    expect(onNavigate).not.toHaveBeenCalled();

    // 1. Add first guest via GET /guests?q=Nguyễn Văn An
    await user.type(screen.getByTestId('guest-search-input'), 'Nguyễn Văn An');
    const searchResults = await screen.findByTestId('guest-search-results');
    const pickBtn = await within(searchResults).findByTestId(
      'pick-guest-00000000-0301-4000-8000-000000000001',
      undefined,
      { timeout: 5000 },
    );
    await user.click(pickBtn);

    // 2. Add second guest manually
    await user.click(screen.getByTestId('add-guest-button'));
    await user.type(screen.getByTestId('guest-fullname-1'), 'Trần Thị Bình');

    // Attempt submit with 2 guests but 0 representatives -> blocked
    await user.click(screen.getByTestId('submit-individual-reservation'));
    await waitFor(
      () => {
        expect(screen.getByTestId('guests-list-error')).toHaveTextContent(
          'Phòng phải có đúng 1 khách đại diện.',
        );
      },
      { timeout: 5000 },
    );
    expect(onNavigate).not.toHaveBeenCalled();

    // Mark guest 1 as representative -> list error clears immediately; toggling guest 0 keeps only 1 representative
    await user.click(screen.getByTestId('guest-rep-checkbox-1'));
    await waitFor(() => {
      expect(screen.queryByTestId('guests-list-error')).not.toBeInTheDocument();
    });
    expect(screen.getByTestId('guest-rep-checkbox-1')).toBeChecked();
    expect(screen.getByTestId('guest-rep-checkbox-0')).not.toBeChecked();

    await user.click(screen.getByTestId('guest-rep-checkbox-0'));
    expect(screen.getByTestId('guest-rep-checkbox-0')).toBeChecked();
    expect(screen.getByTestId('guest-rep-checkbox-1')).not.toBeChecked();

    // Submit succeeds -> redirects to /frontdesk + toast
    await user.click(screen.getByTestId('submit-individual-reservation'));
    await waitFor(
      () => {
        expect(onNavigate).toHaveBeenCalledWith('/frontdesk');
      },
      { timeout: 5000 },
    );

    const parsedPayload = CreateIndividualReservationRequest.parse(capturedPayload);
    expect(parsedPayload.room.guests).toHaveLength(2);
    expect(parsedPayload.room.guests[0]?.isRepresentative).toBe(true);
    expect(parsedPayload.room.guests[1]?.isRepresentative).toBe(false);
    expect(parsedPayload.room.roomId).toBe(room201.id);
    expect(
      await screen.findByText('Tạo đặt phòng W032200 thành công', { exact: true }),
    ).toBeVisible();
  }, 15_000);

  it('hides manual price on FOC with total = 0, and sends fixed price snapshot when enabled', async () => {
    const user = userEvent.setup();
    const onNavigate = vi.fn();
    let capturedPayload: unknown = null;

    server.use(
      http.post(/\/api\/v1\/reservations\/individual$/, async ({ request }) => {
        capturedPayload = await request.json();
        return HttpResponse.json(
          {
            id: '00000000-0501-4000-8000-000000000778',
            code: 'W032201',
            kind: 'INDIVIDUAL',
            createdAt: `${today}T10:00:00+07:00`,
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
            groupCode: null,
            groupName: null,
            otaRef: null,
            paymentMethodId: mockCatalog.paymentMethods[0]!.id,
            currency: 'VND',
            exchangeRate: 1,
            companyPaysRoom: false,
            companyPaysService: false,
            hidePriceOnInvoice: false,
            showGuestName: true,
            confirmed: false,
            note: null,
            rooms: [],
          },
          { status: 201 },
        );
      }),
    );

    renderIndividualForm({
      initialRoomId: room201.id,
      initialFrom: fromDate,
      initialTo: toDate,
      onNavigate,
    });

    await waitFor(
      () => {
        expect(screen.getByTestId('summary-total-vnd')).toHaveTextContent('3.270.000 ₫');
      },
      { timeout: 5000 },
    );

    // Add 1 representative guest
    await user.click(screen.getByTestId('tab-guests'));
    await user.click(screen.getByTestId('add-guest-button'));
    await user.type(screen.getByTestId('guest-fullname-0'), 'Lê Thị Cúc');
    await user.click(screen.getByTestId('guest-rep-checkbox-0'));

    // Switch to Pricing tab
    await user.click(screen.getByTestId('tab-pricing'));

    // Select FOC -> hides manual price controls & sets total = 0
    await user.click(screen.getByLabelText(/Loại giá/));
    const priceTypeListbox = await screen.findByRole('listbox');
    await user.click(within(priceTypeListbox).getByRole('option', { name: /FOC/ }));

    await waitFor(
      () => {
        expect(screen.getByTestId('foc-notice')).toBeVisible();
        expect(screen.getByTestId('summary-total-vnd')).toHaveTextContent('0 ₫');
        expect(screen.getByTestId('pricing-tab-total')).toHaveTextContent('0 ₫');
      },
      { timeout: 5000 },
    );
    expect(screen.queryByTestId('fixed-price-switch')).not.toBeInTheDocument();
    expect(screen.queryByTestId('manual-price-vnd-input')).not.toBeInTheDocument();

    // Switch back to CB, toggle fixed price ON, set 950.000 + 10% discount
    await user.click(screen.getByLabelText(/Loại giá/));
    const cbListbox = await screen.findByRole('listbox');
    await user.click(within(cbListbox).getByRole('option', { name: /^CB/ }));

    const fixedSwitch = await screen.findByTestId('fixed-price-switch');
    await user.click(fixedSwitch);

    const manualVnd = await screen.findByTestId('manual-price-vnd-input');
    await user.clear(manualVnd);
    await user.type(manualVnd, '950000');

    await user.click(screen.getByRole('button', { name: '10%' }));

    // 3 nights * 950.000 = 2.850.000 - 10% (285.000) = 2.565.000
    await waitFor(
      () => {
        expect(screen.getByTestId('summary-total-vnd')).toHaveTextContent('2.565.000 ₫');
      },
      { timeout: 5000 },
    );

    await user.click(screen.getByTestId('submit-individual-reservation'));
    await waitFor(
      () => {
        expect(onNavigate).toHaveBeenCalledWith('/frontdesk');
      },
      { timeout: 5000 },
    );

    const parsed = CreateIndividualReservationRequest.parse(capturedPayload);
    expect(parsed.room.fixedPrice).toBe(true);
    expect(parsed.room.priceVnd).toBe(950_000);
    expect(parsed.room.discountPercent).toBe(10);
  }, 15_000);

  it('quick-adds a company via POST /companies and surfaces 409 room overlap in Vietnamese', async () => {
    const user = userEvent.setup();

    server.use(
      http.post(/\/api\/v1\/reservations\/individual$/, () =>
        HttpResponse.json(
          {
            code: 'ROOM_OVERLAP',
            message: 'Phòng 201 đã bị trùng lịch trong khoảng thời gian này.',
          },
          { status: 409 },
        ),
      ),
    );

    renderIndividualForm({
      initialRoomId: room201.id,
      initialFrom: fromDate,
      initialTo: toDate,
    });

    await waitFor(
      () => {
        expect(screen.getByTestId('summary-total-vnd')).toHaveTextContent('3.270.000 ₫');
      },
      { timeout: 5000 },
    );

    // Quick add company
    await user.click(screen.getByTestId('open-quick-company'));
    await user.type(screen.getByLabelText(/Mã công ty/), 'SUNTOUR');
    await user.type(screen.getByLabelText(/Tên công ty/), 'Công ty Sun Tour');
    await user.click(screen.getByTestId('quick-company-submit'));

    await waitFor(
      () => {
        expect(screen.getByLabelText(/Công ty \/ Nguồn khách/)).toHaveTextContent(
          'Công ty Sun Tour',
        );
      },
      { timeout: 5000 },
    );

    // Add 1 representative guest
    await user.click(screen.getByTestId('tab-guests'));
    await user.click(screen.getByTestId('add-guest-button'));
    await user.type(screen.getByTestId('guest-fullname-0'), 'Nguyễn Văn Hùng');
    await user.click(screen.getByTestId('guest-rep-checkbox-0'));

    // Submit -> hits 409 ROOM_OVERLAP -> shows Vietnamese error banner and stays on Info tab
    await user.click(screen.getByTestId('submit-individual-reservation'));
    await waitFor(
      () => {
        expect(screen.getByTestId('reservation-submit-error')).toHaveTextContent(
          'Phòng 201 đã bị trùng lịch trong khoảng thời gian này.',
        );
      },
      { timeout: 5000 },
    );
  }, 15_000);

  it('blocks missing required guest fullName and missing room when checkInNow is toggled', async () => {
    const user = userEvent.setup();
    renderIndividualForm({
      initialFrom: fromDate,
      initialTo: toDate,
    });

    await waitFor(
      () => {
        expect(screen.getByTestId('summary-total-vnd')).toHaveTextContent('3.270.000 ₫');
      },
      { timeout: 5000 },
    );

    // Enable checkInNow without selecting a specific room
    await user.click(screen.getByTestId('flag-checkin-now'));

    // Add 1 guest marked representative, but leave fullName blank
    await user.click(screen.getByTestId('tab-guests'));
    await user.click(screen.getByTestId('add-guest-button'));
    await user.click(screen.getByTestId('guest-rep-checkbox-0'));

    await user.click(screen.getByTestId('submit-individual-reservation'));

    await waitFor(
      () => {
        expect(screen.getByText('Phải chọn số phòng cụ thể để check-in ngay.')).toBeVisible();
      },
      { timeout: 5000 },
    );
    expect(screen.getByText('Vui lòng nhập họ và tên khách.')).toBeInTheDocument();
  }, 15_000);

  it('excludes hidden rooms (801, 802, 9000, 9001 and dynamically hidden) from booking room pickers', async () => {
    const user = userEvent.setup();
    const room301 = mockCatalog.rooms.find((r) => r.number === '301')!;
    const room801 = mockCatalog.rooms.find((r) => r.number === '801')!;

    // Simulate availability even if an endpoint forgot to filter hidden rooms
    server.use(
      http.get(/\/api\/v1\/availability(?:\?.*)?$/, () =>
        HttpResponse.json({
          byClass: [
            {
              roomClassId: mockCatalog.roomClasses[0]!.id,
              code: 'TWJUI',
              name: 'Twin Junior',
              total: 4,
              free: 2,
              rackRateVnd: 1_090_000,
            },
          ],
          freeRooms: [
            { roomId: room201.id, number: '201', roomClassCode: 'TWJUI', floor: 2 },
            { roomId: room301.id, number: '301', roomClassCode: 'TWJUI', floor: 3 },
            { roomId: room801.id, number: '801', roomClassCode: 'SINGLE', floor: 8 },
          ],
        }),
      ),
      http.get(/\/api\/v1\/catalog(?:\?.*)?$/, () =>
        HttpResponse.json({
          ...mockCatalog,
          rooms: mockCatalog.rooms.map((r) =>
            r.number === '301' ? { ...r, hidden: true } : r,
          ),
        }),
      ),
    );

    renderIndividualForm({ initialFrom: fromDate, initialTo: toDate });

    await waitFor(() => {
      expect(screen.getByLabelText(/Hạng phòng/)).toHaveTextContent('TWJUI');
    });

    // Class dropdown excludes SINGLE and DOOM
    await user.click(screen.getByLabelText(/Hạng phòng/));
    const classListbox = await screen.findByRole('listbox');
    expect(within(classListbox).queryByRole('option', { name: /SINGLE/ })).not.toBeInTheDocument();
    expect(within(classListbox).queryByRole('option', { name: /DOOM/ })).not.toBeInTheDocument();
    await user.keyboard('{Escape}');

    // Room dropdown shows 201 and excludes hidden room 301
    await user.click(screen.getByLabelText(/Phòng cụ thể/));
    const roomListbox = await screen.findByRole('listbox');
    expect(within(roomListbox).getByRole('option', { name: /Phòng 201/ })).toBeInTheDocument();
    expect(within(roomListbox).queryByRole('option', { name: /Phòng 301/ })).not.toBeInTheDocument();
  }, 15_000);
});
