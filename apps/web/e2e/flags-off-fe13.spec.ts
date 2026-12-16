import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const screenshotOutDir =
  process.env.SCREENSHOT_OUT_DIR || path.resolve(process.cwd(), 'test-results', 'screenshots');

const RES_W032103 = '00000000-0201-4000-8000-000000000004';

function trackErrors(page: Page) {
  const unexpectedConsoleErrors: string[] = [];
  const pageErrors: string[] = [];
  let expect404 = false;

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      if (text.includes('401 (Unauthorized)')) {
        return;
      }
      if (expect404 && text.includes('404 (Not Found)')) {
        return;
      }
      unexpectedConsoleErrors.push(text);
    }
  });

  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  return {
    unexpectedConsoleErrors,
    pageErrors,
    setExpect404: (val: boolean) => {
      expect404 = val;
    },
  };
}

async function loginAsMinh(page: Page) {
  await page.goto('/login', { waitUntil: 'networkidle' });
  await page.getByLabel(/Tên đăng nhập/).fill('minh');
  await page.getByLabel(/Mật khẩu/).fill('ChangeMe@123');
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(page).toHaveURL(/\/frontdesk$/);
  await expect(page.getByTestId('board-grid')).toBeVisible();
}

async function assertNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
}

test.describe('Feature Flags OFF (FE-13: Residence & Invoices hidden by default)', () => {
  test.setTimeout(90_000);

  test('hides residence and invoices from nav/routes/payment UI while payment still succeeds', async ({
    page,
  }) => {
    const { unexpectedConsoleErrors, pageErrors, setExpect404 } = trackErrors(page);
    fs.mkdirSync(screenshotOutDir, { recursive: true });

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAsMinh(page);

    // 1. Desktop navigation hides "Khai báo lưu trú" and "Danh sách thanh toán", keeps others + Báo cáo
    const nav = page.getByRole('navigation');
    await expect(nav.getByRole('link', { name: 'Báo cáo' })).toBeVisible();
    await expect(nav.getByRole('button', { name: 'Khai báo lưu trú' })).toHaveCount(0);
    await expect(nav.getByRole('link', { name: 'Khai báo lưu trú' })).toHaveCount(0);

    await nav.getByRole('button', { name: 'Quản lý thanh toán' }).click();
    await expect(page.getByRole('menuitem', { name: 'Đặt cọc' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Phiếu chi' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Danh sách thanh toán' })).toHaveCount(0);

    await page.screenshot({
      path: path.join(screenshotOutDir, 'nav-flags-off.png'),
      fullPage: true,
    });
    await page.keyboard.press('Escape');

    // Mobile drawer also hides both items
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByTestId('mobile-menu-trigger').click();
    const drawer = page.getByRole('dialog');
    await expect(drawer).toBeVisible();
    await expect(drawer.getByRole('link', { name: 'Đặt cọc' })).toBeVisible();
    await expect(drawer.getByRole('link', { name: 'Phiếu chi' })).toBeVisible();
    await expect(drawer.getByRole('link', { name: 'Báo cáo' })).toBeVisible();
    await expect(drawer.getByRole('link', { name: 'Khai báo lưu trú' })).toHaveCount(0);
    await expect(drawer.getByRole('link', { name: 'Danh sách thanh toán' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();

    // 2. Direct routes /residence and /invoices return real HTTP 404 and render 404 UI
    await page.setViewportSize({ width: 1440, height: 900 });
    setExpect404(true);
    const resResidence = await page.goto('/residence', { waitUntil: 'networkidle' });
    expect(resResidence?.status()).toBe(404);
    await expect(page.getByRole('heading', { name: '404' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'This page could not be found.' })).toBeVisible();

    const resInvoices = await page.goto('/invoices', { waitUntil: 'networkidle' });
    expect(resInvoices?.status()).toBe(404);
    await expect(page.getByRole('heading', { name: '404' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'This page could not be found.' })).toBeVisible();
    setExpect404(false);

    // 2b. /residence/portal-sync stays visible and accessible when FE-13 flags are off
    await page.goto('/residence/portal-sync', { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(/\/residence\/portal-sync$/);
    await expect(page.getByRole('heading', { name: 'Đồng bộ dữ liệu' })).toBeVisible();

    // 3. Reports remain accessible and untouched
    await page.goto('/reports', { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(/\/reports$/);
    await expect(page.getByRole('heading', { name: /Báo cáo/ })).toBeVisible();

    // 4. Payment screen hides receiptType, taxCode, invoice address, print options, and all print-invoice buttons
    await page.goto(`/payments/${RES_W032103}`, { waitUntil: 'networkidle' });
    await expect(page.getByTestId('folio-room-card-0')).toBeVisible();

    await expect(page.locator('#inv-receipt-type')).toHaveCount(0);
    await expect(page.getByTestId('invoice-tax-code')).toHaveCount(0);
    await expect(page.getByTestId('invoice-address')).toHaveCount(0);
    await expect(page.getByText('Ẩn đơn giá phòng')).toHaveCount(0);
    await expect(page.getByTestId('invoice-customer-name')).toBeVisible();
    await expect(page.locator('#inv-company')).toBeVisible();

    for (const width of [1440, 1366]) {
      await page.setViewportSize({ width, height: 900 });
      await assertNoHorizontalOverflow(page);
    }
    await page.setViewportSize({ width: 1440, height: 900 });

    // Select Night 1, fill exact, and submit payment — intercept POST /api/v1/invoices to verify NORMAL payload
    const nightBoxes = page.getByTestId(/^folio-night-checkbox-/);
    await expect(nightBoxes.first()).toBeEnabled();
    await nightBoxes.first().click();
    await page.getByTestId('payment-fill-exact-0').click();

    await page.screenshot({
      path: path.join(screenshotOutDir, 'payment-flags-off.png'),
      fullPage: true,
    });

    const postPromise = page.waitForRequest(
      (req) => req.method() === 'POST' && req.url().endsWith('/api/v1/invoices'),
    );
    await page.getByTestId('submit-invoice-btn').click();
    const postReq = await postPromise;
    const payload = postReq.postDataJSON() as Record<string, unknown>;
    expect(payload.receiptType).toBe('NORMAL');
    expect(payload.taxCode).toBeUndefined();
    expect(payload.address).toBeUndefined();

    const banner = page.getByTestId('invoice-created-banner');
    await expect(banner).toBeVisible();
    const createdCode = ((await banner.textContent()) ?? '').match(/P\d{6}/)?.[0];
    expect(createdCode).toBeTruthy();

    // No "In hóa đơn ngay" button on banner
    await expect(page.getByTestId('print-last-invoice-btn')).toHaveCount(0);
    await expect(page.getByTestId('folio-remaining-total')).toHaveText('2.580.000 ₫');

    await page.screenshot({
      path: path.join(screenshotOutDir, 'payment-success-flags-off.png'),
      fullPage: true,
    });

    // Paid History tab shows the payment record without any print-invoice action
    await page.getByTestId('folio-tab-invoices').click();
    const row = page.getByTestId(`folio-invoice-row-${createdCode!}`);
    await expect(row).toBeVisible();
    await expect(row.getByTestId(`print-invoice-${createdCode!}`)).toHaveCount(0);
    await expect(row.getByTestId(`cancel-invoice-${createdCode!}`)).toBeVisible();

    expect(unexpectedConsoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
