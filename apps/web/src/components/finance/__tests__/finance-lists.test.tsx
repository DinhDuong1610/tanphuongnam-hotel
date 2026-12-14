import * as React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { Toaster, TooltipProvider } from '@tpn/ui';
import { DepositsView } from '@/components/finance/deposits-view';
import { InvoicesView } from '@/components/finance/invoices-view';
import { VouchersView } from '@/components/finance/vouchers-view';
import { LocaleProvider } from '@/i18n/locale-provider';
import { createAppQueryClient } from '@/lib/api';
import { resetMockState } from '@/mocks/state';

function wrapFinanceList(ui: React.ReactNode) {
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

describe('Finance List Screens (FE-07)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetMockState({ authenticatedAs: 'minh' });
  });

  it('DepositsView supports collect, filter, partial refund, cancel with reason, and print preview', async () => {
    const user = userEvent.setup();
    wrapFinanceList(<DepositsView />);

    await screen.findByTestId('deposits-total-badge');

    // Collect new deposit for W032103
    await user.click(screen.getByTestId('deposits-collect-btn'));
    const collectDialog = await screen.findByTestId('collect-deposit-dialog');
    await user.type(within(collectDialog).getByTestId('collect-deposit-res-search'), 'W032103');
    await waitFor(async () => {
      await user.click(within(collectDialog).getByRole('combobox', { name: /Đặt phòng/ }));
      expect(screen.getByRole('option', { name: /W032103/ })).toBeInTheDocument();
    });
    await user.click(screen.getByRole('option', { name: /W032103/ }));

    await user.type(within(collectDialog).getByTestId('collect-deposit-amount-vnd'), '1000000');
    await user.type(within(collectDialog).getByTestId('collect-deposit-note'), 'Cọc test unit');
    await user.click(within(collectDialog).getByTestId('collect-deposit-submit'));

    await waitFor(() => {
      expect(screen.queryByTestId('collect-deposit-dialog')).not.toBeInTheDocument();
    });

    // Filter by reservation code W032103 to isolate the new deposit
    await user.type(screen.getByTestId('deposits-filter-res-code'), 'W032103');
    await user.click(screen.getByTestId('deposits-apply-filter'));

    const printButtons = await screen.findAllByTestId(/^deposit-print-/);
    expect(printButtons.length).toBeGreaterThanOrEqual(1);
    const depCode = printButtons[0]!.getAttribute('data-testid')!.replace('deposit-print-', '');

    // Print deposit slip (server A4 HTML iframe)
    await user.click(printButtons[0]!);
    const depFrame = await screen.findByTestId('deposit-print-iframe');
    expect(depFrame.getAttribute('srcdoc')).toContain(depCode);
    await user.click(screen.getByTestId('deposit-print-dialog-close'));

    // Partial refund 300,000 VND -> available drops to 700,000 VND
    await user.click(screen.getByTestId(`deposit-refund-${depCode}`));
    const refundDialog = await screen.findByTestId('refund-deposit-dialog');
    const refundInput = within(refundDialog).getByTestId('refund-deposit-amount-vnd');
    await user.clear(refundInput);
    await user.type(refundInput, '300000');
    await user.click(within(refundDialog).getByTestId('refund-deposit-submit'));

    await waitFor(() => {
      expect(screen.queryByTestId('refund-deposit-dialog')).not.toBeInTheDocument();
    });
    expect(await screen.findByText('700.000 ₫')).toBeInTheDocument();

    // Collect another deposit on W032103 and cancel it with required reason
    await user.click(screen.getByTestId('deposits-collect-btn'));
    const collect2 = await screen.findByTestId('collect-deposit-dialog');
    await user.type(within(collect2).getByTestId('collect-deposit-res-search'), 'W032103');
    await waitFor(async () => {
      await user.click(within(collect2).getByRole('combobox', { name: /Đặt phòng/ }));
      expect(screen.getByRole('option', { name: /W032103/ })).toBeInTheDocument();
    });
    await user.click(screen.getByRole('option', { name: /W032103/ }));
    await user.type(within(collect2).getByTestId('collect-deposit-amount-vnd'), '400000');
    await user.click(within(collect2).getByTestId('collect-deposit-submit'));
    await waitFor(() => {
      expect(screen.queryByTestId('collect-deposit-dialog')).not.toBeInTheDocument();
    });

    const cancelBtns = await screen.findAllByTestId(/^deposit-cancel-/);
    await user.click(cancelBtns[0]!);
    const cancelDialog = await screen.findByTestId('cancel-deposit-dialog');
    await user.type(within(cancelDialog).getByTestId('cancel-deposit-dialog-reason'), 'Hủy phiếu cọc nhầm');
    await user.click(within(cancelDialog).getByTestId('cancel-deposit-dialog-confirm'));

    await waitFor(() => {
      expect(screen.queryByTestId('cancel-deposit-dialog')).not.toBeInTheDocument();
    });
    expect(await screen.findByText('Đã hủy')).toBeInTheDocument();
  }, 30_000);

  it('InvoicesView displays invoices, company debts modal, filters, and print modal', async () => {
    const user = userEvent.setup();
    wrapFinanceList(<InvoicesView />);

    await screen.findByTestId('invoices-total-badge');

    // Open Company Debts dialog
    await user.click(screen.getByTestId('invoices-debts-btn'));
    const debtsDialog = await screen.findByTestId('company-debts-dialog');
    expect(debtsDialog).toBeInTheDocument();
    await user.click(within(debtsDialog).getAllByRole('button', { name: 'Đóng' })[0]!);

    // Filter by invoice code prefix
    const firstPrintBtn = (await screen.findAllByTestId(/^invoice-print-/))[0]!;
    const invCode = firstPrintBtn.getAttribute('data-testid')!.replace('invoice-print-', '');
    await user.type(screen.getByTestId('invoices-filter-code'), invCode);
    await user.click(screen.getByTestId('invoices-apply-filter'));

    await waitFor(() => {
      expect(screen.getAllByTestId(/^invoice-print-/).length).toBe(1);
    });

    // Open Print modal (GET /invoices/:id + GET /invoices/:id/print HTML)
    await user.click(screen.getByTestId(`invoice-print-${invCode}`));
    const invFrame = await screen.findByTestId('invoice-print-iframe');
    expect(invFrame.getAttribute('srcdoc')).toContain(invCode);
  }, 20_000);

  it('VouchersView renders 21 reasons, supports create, edit, print, and soft-delete filter', async () => {
    const user = userEvent.setup();
    wrapFinanceList(<VouchersView />);

    const reasonBadge = await screen.findByTestId('vouchers-reasons-count-badge');
    expect(reasonBadge).toHaveTextContent('21');
    expect(screen.getByText('002660')).toBeInTheDocument();

    // Create voucher
    await user.click(screen.getByTestId('vouchers-create-btn'));
    const formDialog = await screen.findByTestId('voucher-form-dialog');
    await user.type(within(formDialog).getByTestId('voucher-receiver-input'), 'Công ty Cấp nước ĐN');
    await user.type(within(formDialog).getByTestId('voucher-address-input'), '57 Xô Viết Nghệ Tĩnh');
    await user.type(within(formDialog).getByTestId('voucher-amount-input'), '950000');
    await user.type(within(formDialog).getByTestId('voucher-note-input'), 'Tiền nước tháng 4');
    await user.click(within(formDialog).getByTestId('voucher-form-submit'));

    await waitFor(() => {
      expect(screen.queryByTestId('voucher-form-dialog')).not.toBeInTheDocument();
    });
    expect(await screen.findByText('Công ty Cấp nước ĐN')).toBeInTheDocument();

    const newEditBtn = await screen.findByTestId('voucher-edit-002670');
    await user.click(newEditBtn);
    const editDialog = await screen.findByTestId('voucher-form-dialog');
    const receiverEdit = within(editDialog).getByTestId('voucher-receiver-input');
    await user.clear(receiverEdit);
    await user.type(receiverEdit, 'Công ty Nước ĐN (Đã sửa)');
    await user.click(within(editDialog).getByTestId('voucher-form-submit'));

    await waitFor(() => {
      expect(screen.queryByTestId('voucher-form-dialog')).not.toBeInTheDocument();
    });
    expect(await screen.findByText('Công ty Nước ĐN (Đã sửa)')).toBeInTheDocument();

    // Print voucher (server A4 HTML iframe)
    await user.click(screen.getByTestId('voucher-print-002670'));
    const voucherFrame = await screen.findByTestId('voucher-print-iframe');
    expect(voucherFrame.getAttribute('srcdoc')).toContain('002670');
    await user.click(screen.getByTestId('voucher-print-dialog-close'));

    // Soft-delete voucher 002670 and verify under deleted=true filter
    await user.click(screen.getByTestId('voucher-delete-002670'));
    const delDialog = await screen.findByTestId('voucher-remove-dialog');
    await user.type(within(delDialog).getByTestId('voucher-remove-dialog-reason'), 'Xóa chứng từ test');
    await user.click(within(delDialog).getByTestId('voucher-remove-dialog-confirm'));

    await waitFor(() => {
      expect(screen.queryByTestId('voucher-remove-dialog')).not.toBeInTheDocument();
    });
    expect(screen.queryByText('002670')).not.toBeInTheDocument();

    await user.click(screen.getByRole('combobox', { name: /Trạng thái xóa/ }));
    await user.click(screen.getByRole('option', { name: 'Đã xóa mềm' }));
    await user.click(screen.getByTestId('vouchers-apply-filter'));

    expect(await screen.findByText('002670')).toBeInTheDocument();
  }, 30_000);
});
