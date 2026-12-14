import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const screenshotOutDir =
  process.env.SCREENSHOT_OUT_DIR || path.resolve(process.cwd(), 'test-results', 'screenshots');

const ALL_REPORT_SLUGS = [
  'cashier',
  'room-status-daily',
  'monthly-bookings-by-company',
  'front-desk-room-revenue',
  'daily-revenue',
  'stay-list',
  'guests-in-house',
  'occupancy',
  'company-debt',
] as const;

function trackErrors(page: Page) {
  const unexpectedConsoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      if (
        text.includes('401 (Unauthorized)') ||
        text.includes('503 (Service Unavailable)')
      ) {
        return;
      }
      unexpectedConsoleErrors.push(text);
    }
  });

  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  return { unexpectedConsoleErrors, pageErrors };
}

async function loginAsMinh(page: Page) {
  await page.goto('/login', { waitUntil: 'networkidle' });
  await page.getByLabel(/Tên đăng nhập/).fill('minh');
  await page.getByLabel(/Mật khẩu/).fill('ChangeMe@123');
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(page).toHaveURL(/\/frontdesk$/);
  await expect(page.getByTestId('board-grid')).toBeVisible();
}

async function assertNoPageOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
}

test.describe('Reports module (FE-09, MSW)', () => {
  test.setTimeout(90_000);

  test('navigates all 9 reports, filters via URL query string, exports Excel/PDF, opens In A4, and handles 503', async ({
    page,
  }) => {
    const { unexpectedConsoleErrors, pageErrors } = trackErrors(page);
    fs.mkdirSync(screenshotOutDir, { recursive: true });

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAsMinh(page);

    // 1. Navigate to /reports from top navigation
    await page.getByRole('link', { name: 'Báo cáo' }).click();
    await expect(page).toHaveURL(/\/reports$/);
    await expect(page.getByTestId('reports-index-grid')).toBeVisible();
    for (const slug of ALL_REPORT_SLUGS) {
      await expect(page.getByTestId(`report-card-${slug}`)).toBeVisible();
    }

    // 2. Visit Cashier report, verify sections/totals + desktop/tablet screenshots
    await page.getByTestId('report-card-cashier').click();
    await expect(page).toHaveURL(/\/reports\/cashier$/);
    await expect(page.getByTestId('cashier-report-body')).toBeVisible();
    await expect(page.getByTestId('cashier-total-paymentsVnd')).toContainText('3.340.000 ₫');
    await expect(page.getByTestId('cashier-total-vouchersVnd')).toContainText('420.000 ₫');
    await expect(page.getByTestId('cashier-total-grandTotalVnd')).toContainText('2.920.000 ₫');
    await assertNoPageOverflow(page);
    await page.screenshot({
      path: path.join(screenshotOutDir, 'reports-cashier-desktop.png'),
      fullPage: true,
    });

    await page.setViewportSize({ width: 1024, height: 768 });
    await assertNoPageOverflow(page);
    await page.screenshot({
      path: path.join(screenshotOutDir, 'reports-cashier-tablet.png'),
      fullPage: true,
    });
    await page.setViewportSize({ width: 1440, height: 900 });

    // Excel & PDF downloads on Cashier (assert filename + Content-Type)
    const cashierXlsxResponsePromise = page.waitForResponse(
      (res) => res.url().includes('/api/v1/reports/cashier') && res.url().includes('format=xlsx'),
    );
    const cashierXlsxDownloadPromise = page.waitForEvent('download');
    await page.getByTestId('report-export-xlsx-btn').click();
    const [cashierXlsxResponse, cashierXlsxDownload] = await Promise.all([
      cashierXlsxResponsePromise,
      cashierXlsxDownloadPromise,
    ]);
    expect(cashierXlsxResponse.headers()['content-type']).toContain('spreadsheetml.sheet');
    expect(cashierXlsxDownload.suggestedFilename()).toMatch(/^cashier-\d{4}-\d{2}-\d{2}\.xlsx$/);

    const cashierPdfResponsePromise = page.waitForResponse(
      (res) => res.url().includes('/api/v1/reports/cashier') && res.url().includes('format=pdf'),
    );
    const cashierPdfDownloadPromise = page.waitForEvent('download');
    await page.getByTestId('report-export-pdf-btn').click();
    const [cashierPdfResponse, cashierPdfDownload] = await Promise.all([
      cashierPdfResponsePromise,
      cashierPdfDownloadPromise,
    ]);
    expect(cashierPdfResponse.headers()['content-type']).toContain('application/pdf');
    expect(cashierPdfDownload.suggestedFilename()).toMatch(/^cashier-\d{4}-\d{2}-\d{2}\.pdf$/);

    // In A4 print preview dialog opens with PDF blob URL
    await page.getByTestId('report-print-a4-btn').click();
    const previewDialog = page.getByTestId('report-print-preview-dialog');
    await expect(previewDialog).toBeVisible();
    await expect(previewDialog.getByTestId('report-print-preview-iframe')).toHaveAttribute(
      'src',
      /^blob:/,
    );
    await previewDialog.getByTestId('report-print-preview-dialog-close').click();
    await expect(previewDialog).toBeHidden();

    // 3. Occupancy day & month view + URL persistence + desktop/tablet screenshots
    await page.goto('/reports/occupancy', { waitUntil: 'networkidle' });
    await expect(page.getByTestId('occupancy-report-body')).toBeVisible();
    await expect(page.getByTestId('report-summary-card-occupancy')).toContainText('%');
    await assertNoPageOverflow(page);
    await page.screenshot({
      path: path.join(screenshotOutDir, 'reports-occupancy-desktop.png'),
      fullPage: true,
    });

    await page.getByTestId('report-groupby-month').click();
    await page.getByTestId('report-apply-filters-btn').click();
    await expect(page).toHaveURL(/groupBy=month/);
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.getByTestId('report-groupby-month')).toHaveAttribute('aria-pressed', 'true');

    await page.setViewportSize({ width: 1024, height: 768 });
    await assertNoPageOverflow(page);
    await page.screenshot({
      path: path.join(screenshotOutDir, 'reports-occupancy-tablet.png'),
      fullPage: true,
    });
    await page.setViewportSize({ width: 1440, height: 900 });

    // 4. Guests in house filters + desktop/tablet screenshots
    await page.goto('/reports/guests-in-house', { waitUntil: 'networkidle' });
    await expect(page.getByTestId('report-table-guests-in-house')).toBeVisible();
    await assertNoPageOverflow(page);
    await page.screenshot({
      path: path.join(screenshotOutDir, 'reports-guests-in-house-desktop.png'),
      fullPage: true,
    });

    await page.setViewportSize({ width: 1024, height: 768 });
    await assertNoPageOverflow(page);
    await page.screenshot({
      path: path.join(screenshotOutDir, 'reports-guests-in-house-tablet.png'),
      fullPage: true,
    });
    await page.setViewportSize({ width: 1440, height: 900 });

    await page.getByTestId('report-filter-room').fill('202');
    await page.getByTestId('report-apply-filters-btn').click();
    await expect(page).toHaveURL(/room=202/);
    await expect(page.getByTestId('report-table-guests-in-house')).toContainText('Nguyễn Văn An');

    // 5. Stay list Excel + PDF downloads & 503 handling
    await page.goto('/reports/stay-list', { waitUntil: 'networkidle' });
    await expect(page.getByTestId('report-table-stay-list')).toBeVisible();

    const stayXlsxRes = page.waitForResponse(
      (res) => res.url().includes('/api/v1/reports/stay-list') && res.url().includes('format=xlsx'),
    );
    const stayXlsxDl = page.waitForEvent('download');
    await page.getByTestId('report-export-xlsx-btn').click();
    const [stayXlsxResponse, stayXlsxDownload] = await Promise.all([stayXlsxRes, stayXlsxDl]);
    expect(stayXlsxResponse.headers()['content-type']).toContain('spreadsheetml.sheet');
    expect(stayXlsxDownload.suggestedFilename()).toMatch(/^stay-list-\d{4}-\d{2}-\d{2}\.xlsx$/);

    const stayPdfRes = page.waitForResponse(
      (res) => res.url().includes('/api/v1/reports/stay-list') && res.url().includes('format=pdf'),
    );
    const stayPdfDl = page.waitForEvent('download');
    await page.getByTestId('report-export-pdf-btn').click();
    const [stayPdfResponse, stayPdfDownload] = await Promise.all([stayPdfRes, stayPdfDl]);
    expect(stayPdfResponse.headers()['content-type']).toContain('application/pdf');
    expect(stayPdfDownload.suggestedFilename()).toMatch(/^stay-list-\d{4}-\d{2}-\d{2}\.pdf$/);

    // Simulate 503 PDF unavailable (intercepting page fetch before MSW service worker)
    await page.evaluate(() => {
      const origFetch = window.fetch.bind(window);
      (window as unknown as { __origFetch?: typeof fetch }).__origFetch = origFetch;
      window.fetch = async (input, init) => {
        const url =
          typeof input === 'string'
            ? input
            : input instanceof URL
              ? input.toString()
              : input.url;
        if (url.includes('/api/v1/reports/stay-list') && url.includes('format=pdf')) {
          return new Response(
            JSON.stringify({
              code: 'SERVICE_UNAVAILABLE',
              message: 'PDF chưa sẵn sàng: cài Chromium bằng npx playwright install chromium.',
            }),
            { status: 503, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return origFetch(input, init);
      };
    });
    await page.getByTestId('report-print-a4-btn').click();
    await expect(page.getByTestId('report-export-error')).toContainText(
      'PDF chưa sẵn sàng trên máy chủ',
    );
    await page.evaluate(() => {
      const win = window as unknown as { __origFetch?: typeof fetch };
      if (win.__origFetch) {
        window.fetch = win.__origFetch;
        delete win.__origFetch;
      }
    });

    // 6. Verify remaining reports render cleanly (including company-debt [cần xác nhận])
    for (const slug of [
      'room-status-daily',
      'monthly-bookings-by-company',
      'front-desk-room-revenue',
      'daily-revenue',
      'company-debt',
    ] as const) {
      await page.goto(`/reports/${slug}`, { waitUntil: 'networkidle' });
      await expect(page.getByTestId('report-header-card')).toBeVisible();
      await expect(page.getByTestId(`report-table-${slug}`)).toBeVisible();
      await assertNoPageOverflow(page);
    }
    await expect(page.getByTestId('company-debt-confirmation-note')).toContainText(
      '[cần xác nhận]',
    );

    expect(unexpectedConsoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
