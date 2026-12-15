import * as React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CreateIndividualReservationRequest } from '@tpn/contracts';
import { Toaster, TooltipProvider, addDaysIso, todayHotelIso } from '@tpn/ui';
import { PaymentFolioView } from '@/components/finance/payment-folio-view';
import { PrintPreviewDialog } from '@/components/finance/print-preview-dialog';
import { LocaleProvider } from '@/i18n/locale-provider';
import { createAppQueryClient } from '@/lib/api';
import { server } from '@/mocks/node';
import {
  computeMockAvailability,
  createMockDeposit,
  createMockIndividualReservation,
  createMockPaymentTransfer,
  getMockCatalogSnapshot,
  resetMockState,
  updateMockReservationRoom,
} from '@/mocks/state';

const RES_W032103 = '00000000-0201-4000-8000-000000000004';
const RES_B000042 = '00000000-0201-4000-8000-00000000000c';

function wrapFinanceView(ui: React.ReactNode) {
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

describe('PaymentFolioView (FE-07)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetMockState({ authenticatedAs: 'minh' });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('creates partial invoice per night, locks billed night, handles 409 conflict, prints, and cancels invoice', async () => {
    vi.stubEnv('NEXT_PUBLIC_FEATURE_INVOICES', 'enabled');
    const user = userEvent.setup();
    wrapFinanceView(<PaymentFolioView reservationId={RES_W032103} />);

    // Wait for charges table
    const nightBoxes = await screen.findAllByTestId(/^folio-night-checkbox-/);
    expect(nightBoxes.length).toBeGreaterThanOrEqual(2);
    const firstNightBox = nightBoxes[0]!;
    const secondNightBox = nightBoxes[1]!;

    // Select only Night 1 & pay exact
    await user.click(firstNightBox);
    await user.click(screen.getByTestId('payment-fill-exact-0'));
    await user.click(screen.getByTestId('submit-invoice-btn'));

    const banner = await screen.findByTestId('invoice-created-banner');
    expect(banner).toHaveTextContent(/P\d{6}/);
    const createdCodeMatch = banner.textContent?.match(/P\d{6}/);
    expect(createdCodeMatch).toBeTruthy();
    const createdCode = createdCodeMatch![0];

    // Billed Night 1 checkbox is now locked/disabled; Night 2 remains enabled
    await waitFor(() => {
      expect(firstNightBox).toBeDisabled();
      expect(secondNightBox).toBeEnabled();
    });

    // Open Print Preview via banner button (calls GET /invoices/:id JSON & GET /invoices/:id/print text/html)
    await user.click(screen.getByTestId('print-last-invoice-btn'));
    const printDialog = await screen.findByTestId('invoice-print-dialog');
    const printFrame = await within(printDialog).findByTestId('invoice-print-iframe');
    expect(printFrame.getAttribute('sandbox')).toBe('allow-same-origin allow-modals');
    expect(printFrame.getAttribute('srcdoc')).toContain(createdCode);

    // Toggle hidePrice flag dynamically -> re-fetches HTML with hidePrice=true
    await user.click(within(printDialog).getByTestId('print-flag-hidePrice'));
    await waitFor(() => {
      expect(
        within(printDialog).getByTestId('invoice-print-iframe').getAttribute('srcdoc'),
      ).toContain('hidePrice=true');
    });
    await user.click(within(printDialog).getByTestId('invoice-print-dialog-close'));
    await waitFor(() => {
      expect(screen.queryByTestId('invoice-print-dialog')).not.toBeInTheDocument();
    });

    // Simulate concurrent 409 CONFLICT when another cashier bills Night 2 first
    server.use(
      http.post('*/api/v1/invoices', () =>
        HttpResponse.json(
          { code: 'CONFLICT', message: 'Room night already invoiced' },
          { status: 409 },
        ),
      ),
    );
    await user.click(secondNightBox);
    await user.click(screen.getByTestId('payment-fill-exact-0'));
    await user.click(screen.getByTestId('submit-invoice-btn'));

    const submitErr = await screen.findByTestId('invoice-submit-error');
    expect(submitErr).toHaveTextContent('Một hoặc nhiều đêm phòng/khoản chuyển đã được xuất hóa đơn trước đó');
    server.resetHandlers();

    // Switch to Paid History tab -> Cancel the created invoice with required reason
    await user.click(screen.getByTestId('folio-tab-invoices'));
    await user.click(await screen.findByTestId(`cancel-invoice-${createdCode}`));

    const cancelDialog = await screen.findByTestId('cancel-invoice-dialog');
    await user.click(within(cancelDialog).getByTestId('cancel-invoice-dialog-confirm'));
    expect(await within(cancelDialog).findByRole('alert')).toBeInTheDocument();

    await user.type(
      within(cancelDialog).getByTestId('cancel-invoice-dialog-reason'),
      'Khách đổi phương thức thanh toán',
    );
    await user.click(within(cancelDialog).getByTestId('cancel-invoice-dialog-confirm'));

    await waitFor(() => {
      expect(screen.queryByTestId('cancel-invoice-dialog')).not.toBeInTheDocument();
    });
    const invRow = await screen.findByTestId(`folio-invoice-row-${createdCode}`);
    expect(invRow).toHaveTextContent('Đã hủy');
    expect(invRow).toHaveTextContent('Minh');
  }, 25_000);

  it('supports applying deposit, mixed VND + USD split payment, and overpayment negative remaining balance', async () => {
    const user = userEvent.setup();
    wrapFinanceView(<PaymentFolioView reservationId={RES_B000042} />);

    // Select 1 night of the first group room (rooms on B000042 have seeded deposits)
    const nightBoxes = await screen.findAllByTestId(/^folio-night-checkbox-/);
    await user.click(nightBoxes[0]!);

    // Go to Deposits tab and apply part of the first applicable deposit (500,000 VND)
    await user.click(screen.getByTestId('folio-tab-deposits'));
    const depositInputs = await screen.findAllByTestId(/^apply-deposit-input-/);
    const enabledDepositInput = depositInputs.find((el) => !(el as HTMLInputElement).disabled);
    expect(enabledDepositInput).toBeDefined();

    await user.clear(enabledDepositInput!);
    await user.type(enabledDepositInput!, '500000');

    expect(screen.getByTestId('invoice-applied-deposits')).toHaveTextContent('-500.000 ₫');

    // Add a second split payment row: row 0 = 100,000 VND, row 1 = 200 USD (5,000,000 VND) -> overpayment
    await user.type(screen.getByTestId('payment-vnd-input-0'), '100000');
    await user.click(screen.getByTestId('add-payment-row-btn'));

    await user.click(screen.getByRole('combobox', { name: /Tiền tệ #2/ }));
    await user.click(screen.getByRole('option', { name: 'USD' }));

    const usdInput = await screen.findByTestId('payment-usd-input-1');
    await user.clear(usdInput);
    await user.type(usdInput, '200');

    expect(screen.getByTestId('payment-usd-converted-1')).toHaveTextContent('5.000.000 ₫');
    expect(screen.getByTestId('invoice-payments-total')).toHaveTextContent('5.100.000 ₫');
    expect(screen.getByTestId('invoice-balance-delta').textContent?.trim().startsWith('-')).toBe(true);

    await user.click(screen.getByTestId('submit-invoice-btn'));
    await waitFor(() => {
      const err = screen.queryByTestId('invoice-submit-error');
      if (err) {
        throw new Error(`Unexpected invoice-submit-error: ${err.textContent}`);
      }
      expect(screen.getByTestId('invoice-created-banner')).toBeInTheDocument();
    });

    // Verify created invoice shows negative remaining (refund due) in history
    await user.click(screen.getByTestId('folio-tab-invoices'));
    const historyRows = await screen.findAllByTestId(/^folio-invoice-row-/);
    expect(historyRows.some((row) => row.textContent?.includes('-'))).toBe(true);
  }, 25_000);

  it('creates outgoing payment transfer to another booking and cancels it', async () => {
    const user = userEvent.setup();
    wrapFinanceView(<PaymentFolioView reservationId={RES_W032103} />);

    await user.click(await screen.findByTestId('folio-open-transfer-btn'));
    const dialog = await screen.findByTestId('payment-transfer-dialog');

    await user.type(within(dialog).getByTestId('transfer-target-search'), 'W032104');
    await waitFor(async () => {
      await user.click(within(dialog).getByRole('combobox', { name: /Đặt phòng \/ Đoàn nhận/ }));
      expect(screen.getByRole('option', { name: /W032104/ })).toBeInTheDocument();
    });
    await user.click(screen.getByRole('option', { name: /W032104/ }));

    const amountInput = within(dialog).getByTestId('transfer-amount-input');
    await user.clear(amountInput);
    await user.type(amountInput, '400000');
    await user.click(within(dialog).getByTestId('transfer-submit-btn'));

    await waitFor(() => {
      expect(screen.queryByTestId('payment-transfer-dialog')).not.toBeInTheDocument();
    });

    const transfersSection = await screen.findByTestId('folio-transfers-section');
    expect(transfersSection).toHaveTextContent('400.000 ₫');

    const cancelTransferBtn = within(transfersSection).getByTestId(/^cancel-transfer-/);
    await user.click(cancelTransferBtn);

    const cancelTrDialog = await screen.findByTestId('cancel-transfer-dialog');
    await user.type(
      within(cancelTrDialog).getByTestId('cancel-transfer-dialog-reason'),
      'Chuyển nhầm phòng',
    );
    await user.click(within(cancelTrDialog).getByTestId('cancel-transfer-dialog-confirm'));

    await waitFor(() => {
      expect(screen.queryByTestId('cancel-transfer-dialog')).not.toBeInTheDocument();
    });
    expect(await screen.findByTestId('folio-transfers-section')).toHaveTextContent('Đã hủy');
  }, 25_000);

  it('enforces BE-12 credit rule on underpayment without client block and handles non-HTML print fallback', async () => {
    vi.stubEnv('NEXT_PUBLIC_FEATURE_INVOICES', 'enabled');
    const user = userEvent.setup();
    wrapFinanceView(<PaymentFolioView reservationId={RES_W032103} />);

    // W032103 has 3 nights @ 1.290.000 = 3.870.000 VND, 0 prior credit
    const nightBoxes = await screen.findAllByTestId(/^folio-night-checkbox-/);
    await user.click(nightBoxes[0]!);

    // Client does NOT block submitting 500.000 < 1.290.000 (DECISIONS #33); BE-12 server rejects insufficient total
    const vndInput = screen.getByTestId('payment-vnd-input-0');
    await user.clear(vndInput);
    await user.type(vndInput, '500000');
    await user.click(screen.getByTestId('submit-invoice-btn'));

    expect(await screen.findByTestId('invoice-submit-error')).toHaveTextContent(
      'Thanh toán chưa đủ tổng hóa đơn.',
    );

    // Paying full 1.290.000 succeeds and leaves remaining 2 nights (2.580.000 ₫)
    await user.click(screen.getByTestId('payment-fill-exact-0'));
    await user.click(screen.getByTestId('submit-invoice-btn'));
    expect(await screen.findByTestId('invoice-created-banner')).toHaveTextContent(/P\d{6}/);
    await waitFor(() => {
      expect(screen.getByTestId('folio-remaining-total')).toHaveTextContent('2.580.000 ₫');
    });

    // Non-text/html print response triggers Content-Type error alert + fallback
    server.use(
      http.get(/\/api\/v1\/invoices\/[^/]+\/print(?:\?.*)?$/, () =>
        HttpResponse.json({ unexpected: true }, { status: 200 }),
      ),
    );
    await user.click(screen.getByTestId('print-last-invoice-btn'));
    expect(
      await screen.findByTestId('invoice-print-error', {}, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('invoice-print-iframe')).not.toBeInTheDocument();
  }, 25_000);

  it('carries over prior overpayment into "Điền đủ", applies & restores BE-12 credit cleanly, and warns when folio remaining < 0', async () => {
    const user = userEvent.setup();
    const today = todayHotelIso();
    const tomorrow = addDaysIso(today, 1);
    const dayAfter = addDaysIso(today, 2);
    const cat = getMockCatalogSnapshot();
    const cashMethodId = cat.paymentMethods.find((m) => !m.isDebt)!.id;
    const stdPriceId = cat.priceTypes.find((p) => !p.isFoc)!.id;
    const avail = computeMockAvailability(today, dayAfter);
    const freeIds = new Set(avail.freeRooms.map((r) => r.roomId));
    const freeRoomW = cat.rooms.find((r) => !r.isVirtual && freeIds.has(r.id))!;

    // Booking W (target): 2 nights repriced to 1.090.000 + 900.000, deposit 500.000, transfer in 300.000
    const targetRes = createMockIndividualReservation(
      CreateIndividualReservationRequest.parse({
        bookerName: 'Nguyen Van Repro',
        paymentMethodId: cashMethodId,
        currency: 'VND',
        exchangeRate: 1,
        confirmed: true,
        room: {
          roomClassId: freeRoomW.roomClassId,
          roomId: freeRoomW.id,
          priceTypeId: stdPriceId,
          arrivalAt: `${today}T14:00:00+07:00`,
          departureAt: `${dayAfter}T12:00:00+07:00`,
          fixedPrice: true,
          priceVnd: 1_090_000,
          guests: [
            {
              isRepresentative: true,
              guest: {
                fullName: 'Nguyen Van Repro',
                gender: 'MALE',
                isAdult: true,
                dob: '1990-01-01',
                nationalityIso3: 'VNM',
                idType: 'CCCD',
                idNumber: '048090009991',
                addressLine: '1 Le Loi',
                ward: 'Hai Chau 1',
                province: 'Da Nang',
              },
            },
          ],
        },
      }),
      'Minh',
    );
    const targetRoomId = targetRes.rooms[0]!.id;
    updateMockReservationRoom(targetRoomId, {
      priceFromDate: tomorrow,
      fixedPrice: true,
      priceVnd: 900_000,
    });

    createMockDeposit({
      reservationId: targetRes.id,
      reservationRoomId: targetRoomId,
      currencyCode: 'VND',
      amount: 500_000,
      amountUsd: '0.00',
      exchangeRate: 1,
      paymentMethodId: cashMethodId,
    });

    // Source booking for 300.000 transfer into targetRes
    const sourceRes = createMockIndividualReservation(
      CreateIndividualReservationRequest.parse({
        bookerName: 'Source Transfer',
        paymentMethodId: cashMethodId,
        currency: 'VND',
        exchangeRate: 1,
        confirmed: true,
        room: {
          roomClassId: freeRoomW.roomClassId,
          priceTypeId: stdPriceId,
          arrivalAt: `${today}T14:00:00+07:00`,
          departureAt: `${dayAfter}T12:00:00+07:00`,
          fixedPrice: true,
          priceVnd: 1_000_000,
        },
      }),
      'Minh',
    );
    createMockPaymentTransfer({
      fromReservationRoomId: sourceRes.rooms[0]!.id,
      toReservationId: targetRes.id,
      amountVnd: 300_000,
    });

    wrapFinanceView(<PaymentFolioView reservationId={targetRes.id} />);

    // Payment 1: Night 1 (1.090.000) - Deposit (500.000) = 590.000 due; pay 100.000 + 20 USD (=600.000)
    const nightBoxes = await screen.findAllByTestId(/^folio-night-checkbox-/);
    expect(nightBoxes).toHaveLength(2);
    await user.click(nightBoxes[0]!);

    await user.click(screen.getByTestId('folio-tab-deposits'));
    await user.click(await screen.findByTestId(/^apply-deposit-max-/));
    expect(screen.getByTestId('invoice-total-due')).toHaveTextContent('590.000 ₫');

    await user.click(screen.getByTestId('folio-tab-charges'));
    await user.type(screen.getByTestId('payment-vnd-input-0'), '100000');
    await user.click(screen.getByTestId('add-payment-row-btn'));
    await user.click(screen.getByRole('combobox', { name: /Tiền tệ #2/ }));
    await user.click(screen.getByRole('option', { name: 'USD' }));
    const usdInput = await screen.findByTestId('payment-usd-input-1');
    await user.clear(usdInput);
    await user.type(usdInput, '20');
    expect(screen.getByTestId('invoice-payments-total')).toHaveTextContent('600.000 ₫');

    await user.click(screen.getByTestId('submit-invoice-btn'));
    await screen.findByTestId('invoice-created-banner');

    // Remaining folio balance after 10.000 overpayment = 1.190.000 ₫
    await waitFor(() => {
      expect(screen.getByTestId('folio-remaining-total')).toHaveTextContent('1.190.000 ₫');
    });

    // Payment 2: select Night 2 (900.000) + incoming transfer (300.000) = 1.200.000 gross
    const freshNightBoxes = await screen.findAllByTestId(/^folio-night-checkbox-/);
    expect(freshNightBoxes[0]).toBeDisabled();
    expect(freshNightBoxes[1]).toBeEnabled();
    await user.click(freshNightBoxes[1]!);
    const transferBox = await screen.findByTestId(/^transfer-checkbox-/);
    await user.click(transferBox);

    expect(screen.getByTestId('invoice-selected-gross')).toHaveTextContent('1.200.000 ₫');
    expect(screen.getByTestId('invoice-prior-balance-offset')).toHaveTextContent('-10.000 ₫');
    expect(screen.getByTestId('invoice-total-due')).toHaveTextContent('1.190.000 ₫');

    // Clicking "Điền đủ" fills true remainder 1.190.000 and shows 10.000 applied credit in payment summary
    await user.click(screen.getByTestId('payment-fill-exact-0'));
    const vndInput = screen.getByTestId('payment-vnd-input-0') as HTMLInputElement;
    expect(vndInput.value).toBe('1.190.000');
    expect(screen.getByTestId('invoice-applied-credit')).toHaveTextContent('10.000 ₫');
    expect(screen.getByTestId('invoice-balance-delta')).toHaveTextContent('0 ₫');

    // Submit 1.190.000 directly -> BE-12 applies 10.000 credit -> folio remaining becomes 0 ₫ without "Hoàn khách"
    await user.click(screen.getByTestId('submit-invoice-btn'));
    const banner2 = await screen.findByTestId('invoice-created-banner');
    const code2 = banner2.textContent?.match(/P\d{6}/)?.[0];
    expect(code2).toBeTruthy();

    await waitFor(() => {
      expect(screen.getByTestId('folio-remaining-total')).toHaveTextContent('0 ₫');
    });
    expect(screen.queryByTestId('folio-overpayment-warning')).not.toBeInTheDocument();

    // Cancelling Payment 2 restores the 10.000 credit on the reservation
    await user.click(screen.getByTestId('folio-tab-invoices'));
    await user.click(await screen.findByTestId(`cancel-invoice-${code2!}`));
    const cancelDialog = await screen.findByTestId('cancel-invoice-dialog');
    await user.type(
      within(cancelDialog).getByTestId('cancel-invoice-dialog-reason'),
      'Hủy kiểm tra hoàn tín dụng',
    );
    await user.click(within(cancelDialog).getByTestId('cancel-invoice-dialog-confirm'));
    await waitFor(() => {
      expect(screen.getByTestId('folio-remaining-total')).toHaveTextContent('1.190.000 ₫');
    });

    // Credit is back (10.000); paying 1.180.000 (sum+credit=1.190.000 < 1.200.000) is rejected with 422
    await user.click(screen.getByTestId('folio-tab-charges'));
    const restoredNightBoxes = await screen.findAllByTestId(/^folio-night-checkbox-/);
    await user.click(restoredNightBoxes[1]!);
    await user.click(await screen.findByTestId(/^transfer-checkbox-/));
    expect(screen.getByTestId('invoice-prior-balance-offset')).toHaveTextContent('-10.000 ₫');
    await user.type(screen.getByTestId('payment-vnd-input-0'), '1180000');
    await user.click(screen.getByTestId('submit-invoice-btn'));
    expect(await screen.findByTestId('invoice-submit-error')).toHaveTextContent(
      'Thanh toán chưa đủ tổng hóa đơn.',
    );

    // Overpay by paying 1.250.000 -> folio becomes -60.000 and shows clear refund warning
    const vndRetry = screen.getByTestId('payment-vnd-input-0') as HTMLInputElement;
    await user.clear(vndRetry);
    await user.type(vndRetry, '1250000');
    await user.click(screen.getByTestId('submit-invoice-btn'));

    const warning = await screen.findByTestId('folio-overpayment-warning');
    expect(warning).toHaveTextContent('Khách đã trả thừa 60.000 ₫ — cần hoàn lại');
    expect(screen.getByTestId('folio-remaining-total')).toHaveTextContent('-60.000 ₫');
  }, 35_000);

  it('removes technical GET path, opens new tab without noopener null bug, and warns only when window.open returns null', async () => {
    const user = userEvent.setup();
    const mockOpenedWindow = { opener: window } as unknown as Window;
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(mockOpenedWindow);

    try {
      const { rerender } = wrapFinanceView(
        <PrintPreviewDialog
          open
          onOpenChange={() => {}}
          title="Xem trước hóa đơn"
          description="Bản in hóa đơn khổ A4 (chọn tùy chọn bên dưới trước khi in)."
          pdfUrl="blob:http://localhost/sample.pdf"
          testId="sample-print-dialog"
        />,
      );

      expect(screen.queryByText(/GET \//)).not.toBeInTheDocument();

      // Successful window.open must not pass 'noopener,noreferrer', must null opener, and must NOT show popup-blocked
      await user.click(screen.getByTestId('sample-print-dialog-newtab-btn'));
      expect(openSpy).toHaveBeenCalledWith('blob:http://localhost/sample.pdf', '_blank');
      expect(mockOpenedWindow.opener).toBeNull();
      expect(screen.queryByTestId('sample-print-dialog-popup-blocked')).not.toBeInTheDocument();

      // Blocked window.open (null) shows popup-blocked alert
      openSpy.mockReturnValue(null);
      await user.click(screen.getByTestId('sample-print-dialog-newtab-btn'));
      expect(await screen.findByTestId('sample-print-dialog-popup-blocked')).toHaveTextContent(
        /chặn cửa sổ bật lên/,
      );

      // HTML preview via Blob URL keeps blobUrl alive when open succeeds (no immediate revoke)
      const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
      const createSpy = vi
        .spyOn(URL, 'createObjectURL')
        .mockReturnValue('blob:http://localhost/html-preview');
      try {
        openSpy.mockReturnValue({ opener: window } as unknown as Window);
        rerender(
          <QueryClientProvider client={createAppQueryClient()}>
            <LocaleProvider initialLocale="vi">
              <TooltipProvider delayDuration={0}>
                <PrintPreviewDialog
                  open
                  onOpenChange={() => {}}
                  title="Xem trước hóa đơn"
                  description="Bản in hóa đơn khổ A4 (chọn tùy chọn bên dưới trước khi in)."
                  serverHtml="<html><body>Preview</body></html>"
                  testId="sample-print-dialog"
                />
                <Toaster />
              </TooltipProvider>
            </LocaleProvider>
          </QueryClientProvider>,
        );
        await user.click(screen.getByTestId('sample-print-dialog-newtab-btn'));
        expect(openSpy).toHaveBeenLastCalledWith('blob:http://localhost/html-preview', '_blank');
        expect(revokeSpy).not.toHaveBeenCalled();
      } finally {
        createSpy.mockRestore();
        revokeSpy.mockRestore();
      }
    } finally {
      openSpy.mockRestore();
    }
  });

  it('hides VAT/tax/address-for-invoice fields and all print-invoice actions when invoices flag is off, while payment still succeeds with receiptType NORMAL', async () => {
    vi.stubEnv('NEXT_PUBLIC_FEATURE_INVOICES', '');
    const user = userEvent.setup();
    let capturedBody: Record<string, unknown> | null = null;
    server.use(
      http.post('*/api/v1/invoices', async ({ request }) => {
        capturedBody = (await request.clone().json()) as Record<string, unknown>;
        return undefined;
      }),
    );

    wrapFinanceView(<PaymentFolioView reservationId={RES_W032103} />);

    const nightBoxes = await screen.findAllByTestId(/^folio-night-checkbox-/);
    expect(nightBoxes.length).toBeGreaterThanOrEqual(2);

    // Receipt type, tax code, invoice address, and print option checkboxes are hidden
    expect(screen.queryByLabelText(/Loại hóa đơn/)).not.toBeInTheDocument();
    expect(screen.queryByTestId('invoice-tax-code')).not.toBeInTheDocument();
    expect(screen.queryByTestId('invoice-address')).not.toBeInTheDocument();
    expect(screen.queryByText('Ẩn đơn giá phòng')).not.toBeInTheDocument();

    // Payer name & company remain visible
    expect(screen.getByTestId('invoice-customer-name')).toBeInTheDocument();
    expect(screen.getByLabelText(/Công ty/)).toBeInTheDocument();

    await user.click(nightBoxes[0]!);
    await user.click(screen.getByTestId('payment-fill-exact-0'));
    await user.click(screen.getByTestId('submit-invoice-btn'));

    const banner = await screen.findByTestId('invoice-created-banner');
    expect(banner).toHaveTextContent(/P\d{6}/);
    const createdCode = banner.textContent?.match(/P\d{6}/)?.[0];
    expect(createdCode).toBeTruthy();

    // Print invoice button is hidden in the created banner
    expect(screen.queryByTestId('print-last-invoice-btn')).not.toBeInTheDocument();
    expect(capturedBody).not.toBeNull();
    expect(capturedBody!.receiptType).toBe('NORMAL');
    expect(capturedBody!.taxCode).toBeUndefined();
    expect(capturedBody!.address).toBeUndefined();

    // Paid history tab still works for reviewing/cancelling payments, without print action or receipt type column
    await user.click(screen.getByTestId('folio-tab-invoices'));
    const row = await screen.findByTestId(`folio-invoice-row-${createdCode!}`);
    expect(row).toBeInTheDocument();
    expect(within(row).queryByTestId(`print-invoice-${createdCode!}`)).not.toBeInTheDocument();
    expect(within(row).getByTestId(`cancel-invoice-${createdCode!}`)).toBeInTheDocument();
  }, 25_000);
});
