import * as React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import { Toaster, TooltipProvider } from '@tpn/ui';
import { PaymentFolioView } from '@/components/finance/payment-folio-view';
import { LocaleProvider } from '@/i18n/locale-provider';
import { createAppQueryClient } from '@/lib/api';
import { server } from '@/mocks/node';
import { resetMockState } from '@/mocks/state';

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

  it('creates partial invoice per night, locks billed night, handles 409 conflict, prints, and cancels invoice', async () => {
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

  it('allows partial payment on an invoice and leaves the unpaid remainder on the folio (DECISIONS #33)', async () => {
    const user = userEvent.setup();
    wrapFinanceView(<PaymentFolioView reservationId={RES_W032103} />);

    // W032103 has 3 nights @ 1.290.000 = 3.870.000 VND
    const nightBoxes = await screen.findAllByTestId(/^folio-night-checkbox-/);
    await user.click(nightBoxes[0]!);

    const vndInput = screen.getByTestId('payment-vnd-input-0');
    await user.clear(vndInput);
    await user.type(vndInput, '500000');
    await user.click(screen.getByTestId('submit-invoice-btn'));

    expect(await screen.findByTestId('invoice-created-banner')).toHaveTextContent(/P\d{6}/);
    expect(screen.queryByTestId('invoice-submit-error')).not.toBeInTheDocument();

    // Remaining folio total = 3.870.000 - 500.000 = 3.370.000 ₫
    await waitFor(() => {
      expect(screen.getByTestId('folio-remaining-total')).toHaveTextContent('3.370.000 ₫');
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
});
