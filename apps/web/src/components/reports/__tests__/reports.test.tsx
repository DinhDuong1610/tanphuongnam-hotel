import * as React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { reportDefinitions, type ReportName } from '@tpn/contracts';
import { Toaster, TooltipProvider, addDaysIso, todayHotelIso } from '@tpn/ui';
import { ReportDetailView } from '@/components/reports/report-detail-view';
import { REPORT_REGISTRY } from '@/components/reports/report-registry';
import { ReportTable } from '@/components/reports/report-table';
import { ReportsIndexView } from '@/components/reports/reports-index-view';
import { LocaleProvider } from '@/i18n/locale-provider';
import { createAppQueryClient, reportsApi } from '@/lib/api';
import { server } from '@/mocks/node';
import { resetMockState } from '@/mocks/state';

const mockPush = vi.fn();
const mockReplace = vi.fn();
let mockSearchParamsValue = '';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace }),
  useSearchParams: () => new URLSearchParams(mockSearchParamsValue),
}));

function wrapUi(ui: React.ReactNode, queryClient = createAppQueryClient()) {
  const rendered = render(
    <QueryClientProvider client={queryClient}>
      <LocaleProvider initialLocale="vi">
        <TooltipProvider delayDuration={0}>
          {ui}
          <Toaster />
        </TooltipProvider>
      </LocaleProvider>
    </QueryClientProvider>,
  );
  return { ...rendered, queryClient };
}

describe('Reports module (FE-09)', () => {
  const today = todayHotelIso();

  beforeEach(() => {
    window.localStorage.clear();
    mockPush.mockReset();
    mockReplace.mockReset();
    mockSearchParamsValue = '';
    resetMockState({ authenticatedAs: 'minh' });
  });

  it('MSW returns contract-valid responses and xlsx/pdf blobs with Content-Disposition for all 9 reports', async () => {
    const from = addDaysIso(today, -6);
    const month = today.slice(0, 7);

    const sampleParams: Record<ReportName, Record<string, string>> = {
      cashier: { date: today },
      'room-status-daily': { from: today, to: today },
      'monthly-bookings-by-company': { month },
      'front-desk-room-revenue': { from, to: today },
      'daily-revenue': { from, to: today },
      'stay-list': { from, to: today },
      'guests-in-house': { from, to: today },
      occupancy: { from, to: today, groupBy: 'day' },
      'company-debt': { from, to: today },
    };

    for (const meta of REPORT_REGISTRY) {
      const data = await reportsApi.get(
        meta.slug,
        sampleParams[meta.slug] as Parameters<typeof reportsApi.get<typeof meta.slug>>[1],
      );
      const parsed = reportDefinitions[meta.slug].response.safeParse(data);
      expect(parsed.success, `Contract parse failed for ${meta.slug}`).toBe(true);
    }

    const xlsx = await reportsApi.downloadExport('cashier', { date: today }, 'xlsx');
    expect(xlsx.filename).toBe(`cashier-${today}.xlsx`);
    expect(xlsx.contentType).toContain('spreadsheetml.sheet');
    expect(xlsx.blob.size).toBeGreaterThan(4);

    const pdf = await reportsApi.downloadExport('stay-list', { from, to: today }, 'pdf');
    expect(pdf.filename).toBe(`stay-list-${from}.pdf`);
    expect(pdf.contentType).toContain('application/pdf');
    expect(pdf.blob.size).toBeGreaterThan(20);
  });

  it('renders /reports index with all 9 Vietnamese F16 report links', () => {
    wrapUi(<ReportsIndexView />);
    expect(screen.getByRole('heading', { name: /Báo cáo lễ tân/ })).toBeInTheDocument();
    for (const meta of REPORT_REGISTRY) {
      const card = screen.getByTestId(`report-card-${meta.slug}`);
      expect(card).toHaveAttribute('href', `/reports/${meta.slug}`);
    }
  });

  it('renders cashier 3 sections, method subtotals, grand totals, URL query sync, downloads, print A4 preview, and 503 error', async () => {
    const user = userEvent.setup();
    const createObjectUrlSpy = vi
      .spyOn(URL, 'createObjectURL')
      .mockReturnValue('blob:http://localhost/mock-report-pdf');
    const revokeObjectUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});

    try {
      wrapUi(<ReportDetailView slug="cashier" />);

      await screen.findByTestId('cashier-report-body');
      expect(screen.getByTestId('report-header-title')).toHaveTextContent('Báo cáo thu ngân');
      expect(screen.getByTestId('cashier-section-payments')).toBeInTheDocument();
      expect(screen.getByTestId('cashier-section-deposits')).toBeInTheDocument();
      expect(screen.getByTestId('cashier-section-vouchers')).toBeInTheDocument();

      // Seed data on today: W032108 (1.090.000) + W032114 (2.250.000) = 3.340.000 payments, 420.000 voucher -> 2.920.000
      expect(screen.getByTestId('cashier-total-paymentsVnd')).toHaveTextContent('3.340.000 ₫');
      expect(screen.getByTestId('cashier-total-vouchersVnd')).toHaveTextContent('420.000 ₫');
      expect(screen.getByTestId('cashier-total-grandTotalVnd')).toHaveTextContent('2.920.000 ₫');

      // Submit filter updates URL query string
      const dateInput = screen.getByLabelText('Ngày báo cáo');
      await user.clear(dateInput);
      await user.type(dateInput, '15/12/2026');
      await user.click(screen.getByTestId('report-apply-filters-btn'));
      expect(mockReplace).toHaveBeenCalledWith('/reports/cashier?date=2026-12-15', {
        scroll: false,
      });

      // Reset filters restores today and syncs URL
      await user.click(screen.getByTestId('report-reset-filters-btn'));
      expect(mockReplace).toHaveBeenCalledWith(`/reports/cashier?date=${today}`, {
        scroll: false,
      });

      // Export Excel & PDF trigger blob download
      await user.click(screen.getByTestId('report-export-xlsx-btn'));
      await waitFor(() => expect(anchorClickSpy).toHaveBeenCalledTimes(1));

      await user.click(screen.getByTestId('report-export-pdf-btn'));
      await waitFor(() => expect(anchorClickSpy).toHaveBeenCalledTimes(2));

      // Print A4 opens PrintPreviewDialog with PDF blob iframe
      await user.click(screen.getByTestId('report-print-a4-btn'));
      const dialog = await screen.findByTestId('report-print-preview-dialog');
      expect(within(dialog).getByTestId('report-print-preview-iframe')).toHaveAttribute(
        'src',
        'blob:http://localhost/mock-report-pdf',
      );
      await user.click(within(dialog).getByTestId('report-print-preview-dialog-close'));
      await waitFor(() => {
        expect(screen.queryByTestId('report-print-preview-dialog')).not.toBeInTheDocument();
      });

      // 503 PDF unavailable displays clear Vietnamese message
      server.use(
        http.get(/\/api\/v1\/reports\/cashier(?:\?.*)?$/, () =>
          HttpResponse.json(
            {
              code: 'SERVICE_UNAVAILABLE',
              message: 'PDF chưa sẵn sàng: cài Chromium bằng npx playwright install chromium.',
            },
            { status: 503 },
          ),
        ),
      );
      await user.click(screen.getByTestId('report-print-a4-btn'));
      const errBanner = await screen.findByTestId('report-export-error');
      expect(errBanner).toHaveTextContent('PDF chưa sẵn sàng trên máy chủ');
    } finally {
      createObjectUrlSpy.mockRestore();
      revokeObjectUrlSpy.mockRestore();
      anchorClickSpy.mockRestore();
    }
  }, 15_000);

  it('renders occupancy day/month views, guests-in-house filters, and company-debt [cần xác nhận] note', async () => {
    const user = userEvent.setup();

    // 1. Occupancy day -> month view
    const { unmount: unmountOcc } = wrapUi(<ReportDetailView slug="occupancy" />);
    await screen.findByTestId('occupancy-report-body');
    expect(screen.getByTestId('report-summary-card-occupancy')).toHaveTextContent('%');
    expect(screen.getByTestId('report-summary-card-adrVnd')).toHaveTextContent('₫');
    expect(screen.getByTestId('report-summary-card-revparVnd')).toHaveTextContent('₫');

    await user.click(screen.getByTestId('report-groupby-month'));
    await user.click(screen.getByTestId('report-apply-filters-btn'));
    expect(mockReplace).toHaveBeenCalledWith(expect.stringContaining('groupBy=month'), {
      scroll: false,
    });
    unmountOcc();

    // 2. Guests-in-house filters by guest name & room (with maxLength constraints)
    const { unmount: unmountGuests } = wrapUi(<ReportDetailView slug="guests-in-house" />);
    const guestsTable = await screen.findByTestId('report-table-guests-in-house');
    expect(guestsTable).toHaveTextContent('Nguyễn Văn An');

    expect(screen.getByTestId('report-filter-name')).toHaveAttribute('maxLength', '200');
    expect(screen.getByTestId('report-filter-room')).toHaveAttribute('maxLength', '30');

    await user.type(screen.getByTestId('report-filter-room'), '202');
    await user.click(screen.getByTestId('report-apply-filters-btn'));
    expect(mockReplace).toHaveBeenCalledWith(expect.stringContaining('room=202'), {
      scroll: false,
    });
    unmountGuests();

    // 2b. Monthly bookings uses i18n month labels & ReportTable uses i18n empty fallback
    const { unmount: unmountMonthly } = wrapUi(<ReportDetailView slug="monthly-bookings-by-company" />);
    await screen.findByTestId('report-filters-card');
    await user.click(screen.getByRole('combobox', { name: 'Tháng' }));
    expect(await screen.findByRole('option', { name: 'Tháng 1' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Tháng 12' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    unmountMonthly();

    const { unmount: unmountEmptyTable } = wrapUi(
      <ReportTable
        columns={[{ id: 'name', header: 'Tên', cell: () => null }]}
        rows={[]}
        getRowKey={(_, idx) => String(idx)}
        testId="nit-empty-table"
      />,
    );
    expect(screen.getByTestId('nit-empty-table-empty')).toHaveTextContent('Không có dữ liệu');
    unmountEmptyTable();

    // 3. Company debt shows [cần xác nhận] note and validates reversed range
    wrapUi(<ReportDetailView slug="company-debt" />);
    await screen.findByTestId('company-debt-report-body');
    expect(screen.getByTestId('company-debt-confirmation-note')).toHaveTextContent(
      '[cần xác nhận]',
    );
    expect(screen.getByTestId('report-table-company-debt')).toHaveTextContent('[cần xác nhận]');

    // Range validation: from > to
    const fromInput = screen.getByLabelText('Từ ngày');
    const toInput = screen.getByLabelText('Đến ngày');
    await user.clear(fromInput);
    await user.type(fromInput, '20/12/2026');
    await user.clear(toInput);
    await user.type(toInput, '10/12/2026');
    await user.click(screen.getByTestId('report-apply-filters-btn'));
    expect(screen.getByTestId('report-filter-validation-error')).toHaveTextContent(
      'Từ ngày phải nhỏ hơn hoặc bằng Đến ngày',
    );
  }, 15_000);
});
