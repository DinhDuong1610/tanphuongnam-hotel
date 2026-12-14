import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const screenshotOutDir =
  process.env.SCREENSHOT_OUT_DIR || path.resolve(process.cwd(), 'test-results', 'screenshots');

const RES_W032103 = '00000000-0201-4000-8000-000000000004';
const RES_W032104 = '00000000-0201-4000-8000-000000000005';
const ROOM_204 = '00000000-0101-4000-8000-000000000004';
const ROOM_205 = '00000000-0101-4000-8000-000000000005';
const RES_B000042 = '00000000-0201-4000-8000-00000000000c';
const RES_W032109 = '00000000-0201-4000-8000-000000000010';

function trackErrors(page: Page) {
  const unexpectedConsoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      if (
        text.includes('401 (Unauthorized)') ||
        text.includes('409 (Conflict)') ||
        text.includes('422 (Unprocessable')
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

async function assertNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
}

test.describe('Finance Module (FE-07: Payment / CO Bill, Deposits, Invoices, Vouchers, Print)', () => {
  test.setTimeout(90_000);

  test('partial invoice, lock, 409 handling, print flags, VND+USD+deposit overpayment, and cancel invoice', async ({
    page,
  }) => {
    const { unexpectedConsoleErrors, pageErrors } = trackErrors(page);
    fs.mkdirSync(screenshotOutDir, { recursive: true });

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAsMinh(page);

    // 1. Navigate via Reservation Detail -> Payment / CO Bill for W032109
    await page.goto(`/reservations/${RES_W032109}`, { waitUntil: 'networkidle' });
    const payLink = page.locator(`a[href="/payments/${RES_W032109}"]`).first();
    await expect(payLink).toBeVisible();
    await payLink.click();
    await expect(page).toHaveURL(new RegExp(`/payments/${RES_W032109}$`));
    await expect(page.getByRole('heading', { name: /Thanh toán \/ CO Bill/ })).toBeVisible();
    await expect(page.getByTestId('folio-room-card-0')).toBeVisible();

    for (const width of [1440, 1366]) {
      await page.setViewportSize({ width, height: 900 });
      await assertNoHorizontalOverflow(page);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.screenshot({
      path: path.join(screenshotOutDir, 'payment-folio-desktop.png'),
      fullPage: true,
    });

    await page.setViewportSize({ width: 1024, height: 768 });
    await assertNoHorizontalOverflow(page);
    await page.screenshot({
      path: path.join(screenshotOutDir, 'payment-folio-tablet.png'),
      fullPage: true,
    });
    await page.setViewportSize({ width: 1440, height: 900 });

    // 2. Bill Night 1 -> verify Night 1 locked & Night 2 still enabled
    const nightBoxes = page.getByTestId(/^folio-night-checkbox-/);
    await expect(nightBoxes.first()).toBeEnabled();
    await nightBoxes.first().click();
    await page.getByTestId('payment-fill-exact-0').click();
    await page.getByTestId('submit-invoice-btn').click();

    const banner = page.getByTestId('invoice-created-banner');
    await expect(banner).toBeVisible();
    const bannerText = (await banner.textContent()) ?? '';
    const invCodeMatch = bannerText.match(/P\d{6}/);
    expect(invCodeMatch).toBeTruthy();

    await expect(nightBoxes.first()).toBeDisabled();
    await expect(nightBoxes.nth(1)).toBeEnabled();

    // 3. Open Invoice Print Preview (GET /invoices/:id JSON + GET /invoices/:id/print text/html) & toggle flags
    await page.getByTestId('print-last-invoice-btn').click();
    const printDialog = page.getByTestId('invoice-print-dialog');
    await expect(printDialog).toBeVisible();
    await expect(printDialog.getByTestId('invoice-print-iframe')).toBeVisible();
    await expect(
      printDialog.frameLocator('[data-testid="invoice-print-iframe"]').locator('body'),
    ).toContainText(invCodeMatch![0]);
    await printDialog.getByTestId('print-flag-groupByPrice').click();
    await printDialog.getByTestId('print-flag-hidePrice').click();
    await expect(
      printDialog.frameLocator('[data-testid="invoice-print-iframe"]').locator('body'),
    ).toContainText('Theo hợp đồng');
    await page.screenshot({
      path: path.join(screenshotOutDir, 'invoice-print-preview.png'),
      fullPage: true,
    });
    await printDialog.getByTestId('invoice-print-dialog-close').click();
    await expect(printDialog).toBeHidden();

    // 4. Genuine concurrent 409 CONFLICT: select Night 2 in UI, bill Night 2 via concurrent request, then submit UI
    const night2Box = nightBoxes.nth(1);
    const night2Id = (await night2Box.getAttribute('data-testid'))!.replace(
      'folio-night-checkbox-',
      '',
    );
    await night2Box.click();
    await page.getByTestId('payment-fill-exact-0').click();

    const concurrentOk = await page.evaluate(
      async ({ resId, targetNightId }) => {
        const [catRes, folioRes] = await Promise.all([
          fetch('/api/v1/catalog', { credentials: 'include' }),
          fetch(`/api/v1/reservations/${resId}/folio`, { credentials: 'include' }),
        ]);
        if (!catRes.ok || !folioRes.ok) return false;
        const cat = (await catRes.json()) as {
          paymentMethods: Array<{ id: string; isDebt?: boolean }>;
        };
        const folio = (await folioRes.json()) as {
          lines: Array<{
            reservationRoomId: string;
            roomNightId: string;
            amountVnd: number;
          }>;
        };
        const line = folio.lines.find((l) => l.roomNightId === targetNightId);
        const method = cat.paymentMethods.find((m) => !m.isDebt) ?? cat.paymentMethods[0];
        if (!line || !method) return false;

        const invRes = await fetch('/api/v1/invoices', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            reservationId: resId,
            wholeGroup: false,
            lines: [{ reservationRoomId: line.reservationRoomId, roomNightIds: [targetNightId] }],
            transferIds: [],
            payments: [
              {
                currencyCode: 'VND',
                amount: line.amountVnd,
                amountUsd: '0.00',
                exchangeRate: 1,
                paymentMethodId: method.id,
              },
            ],
            deposits: [],
            totalVnd: line.amountVnd,
            receiptType: 'NORMAL',
            printFlags: {
              combineRooms: false,
              groupByPrice: false,
              hidePrice: false,
              multipleCurrencies: false,
              wholeGroup: false,
            },
          }),
        });
        return invRes.ok;
      },
      { resId: RES_W032109, targetNightId: night2Id },
    );
    expect(concurrentOk).toBe(true);

    await page.getByTestId('submit-invoice-btn').click();
    await expect(page.getByTestId('invoice-submit-error')).toBeVisible();
    await expect(night2Box).toBeDisabled();

    // 5. Mixed VND + USD + Apply Deposit + Overpayment negative remaining on Group B000042, then cancel invoice
    await page.goto(`/payments/${RES_B000042}`, { waitUntil: 'networkidle' });
    await expect(page.getByTestId('folio-room-card-0')).toBeVisible();

    await page.getByTestId(/^folio-night-checkbox-/).first().click();
    await page.getByTestId('folio-tab-deposits').click();
    const firstEnabledDepositInput = page
      .locator('[data-testid^="apply-deposit-input-"]:not([disabled])')
      .first();
    await expect(firstEnabledDepositInput).toBeVisible();
    await firstEnabledDepositInput.fill('500000');
    await expect(page.getByTestId('invoice-applied-deposits')).toContainText('-500.000 ₫');

    await page.getByTestId('payment-vnd-input-0').fill('100000');
    await page.getByTestId('add-payment-row-btn').click();
    await page.getByRole('combobox', { name: /Tiền tệ #2/ }).click();
    await page.getByRole('option', { name: 'USD' }).click();
    await page.getByTestId('payment-usd-input-1').fill('200');

    await expect(page.getByTestId('payment-usd-converted-1')).toContainText('5.000.000 ₫');
    await expect(page.getByTestId('invoice-balance-delta')).toContainText('-');

    await page.getByTestId('submit-invoice-btn').click();
    const groupBanner = page.getByTestId('invoice-created-banner');
    await expect(groupBanner).toBeVisible();
    const groupInvCode = ((await groupBanner.textContent()) ?? '').match(/P\d{6}/)![0];

    await page.getByTestId('folio-tab-invoices').click();
    const groupInvRow = page.getByTestId(`folio-invoice-row-${groupInvCode}`);
    await expect(groupInvRow).toContainText('-');
    await page.getByTestId(`cancel-invoice-${groupInvCode}`).click();

    const cancelInvDialog = page.getByTestId('cancel-invoice-dialog');
    await cancelInvDialog.getByTestId('cancel-invoice-dialog-reason').fill('Hủy kiểm tra E2E');
    await cancelInvDialog.getByTestId('cancel-invoice-dialog-confirm').click();
    await expect(cancelInvDialog).toBeHidden();
    await expect(groupInvRow).toContainText('Đã hủy');
    await expect(groupInvRow).toContainText('Minh');

    expect(unexpectedConsoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('payment transfer and cancel transfer synchronize across source and target folios', async ({
    page,
  }) => {
    const { unexpectedConsoleErrors, pageErrors } = trackErrors(page);

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAsMinh(page);

    // Open W032103 folio via frontdesk action bar (preserves in-memory MSW state across navigation)
    await page.getByTestId(`board-segment-${ROOM_204}`).click();
    await page.getByTestId('action-payment').click();
    await expect(page).toHaveURL(new RegExp(`/payments/${RES_W032103}$`));

    await page.getByTestId('folio-open-transfer-btn').click();
    const transferDialog = page.getByTestId('payment-transfer-dialog');
    await expect(transferDialog).toBeVisible();

    await transferDialog.getByTestId('transfer-target-search').fill('W032104');
    await transferDialog.getByRole('combobox', { name: /Đặt phòng \/ Đoàn nhận/ }).click();
    await page.getByRole('option', { name: /W032104/ }).click();
    await transferDialog.getByTestId('transfer-amount-input').fill('400000');
    await transferDialog.getByTestId('transfer-submit-btn').click();
    await expect(transferDialog).toBeHidden();

    const sourceTransfers = page.locator('[data-testid="folio-transfers-section"]:visible');
    await expect(sourceTransfers).toContainText('400.000 ₫');

    // Navigate via AppShell menu SPA link to frontdesk -> W032104 folio
    await page.getByRole('button', { name: 'Quản lý khách sạn' }).click();
    await page.getByRole('menuitem', { name: 'Tiền sảnh' }).click();
    await expect(page).toHaveURL(/\/frontdesk$/);
    await page.getByTestId(`board-segment-${ROOM_205}`).click();
    await page.getByTestId('action-payment').click();
    await expect(page).toHaveURL(new RegExp(`/payments/${RES_W032104}$`));
    await expect(page.getByRole('heading', { name: /W032104/ })).toBeVisible();

    const incomingRow = page.locator('[data-testid^="transfer-in-row-"]:visible').first();
    await expect(incomingRow).toBeVisible();
    await expect(incomingRow).toContainText('400.000 ₫');

    // Cancel transfer from target folio -> verify cancelled on both target & source
    await incomingRow.getByTestId(/^cancel-transfer-/).first().click();
    const cancelTrDialog = page.getByTestId('cancel-transfer-dialog');
    await cancelTrDialog.getByTestId('cancel-transfer-dialog-reason').fill('Hoàn trả test E2E');
    await cancelTrDialog.getByTestId('cancel-transfer-dialog-confirm').click();
    await expect(cancelTrDialog).toBeHidden();
    await expect(incomingRow).toContainText('Đã hủy');

    await page.getByRole('button', { name: 'Quản lý khách sạn' }).click();
    await page.getByRole('menuitem', { name: 'Tiền sảnh' }).click();
    await expect(page).toHaveURL(/\/frontdesk$/);
    await page.getByTestId(`board-segment-${ROOM_204}`).click();
    await page.getByTestId('action-payment').click();
    await expect(page).toHaveURL(new RegExp(`/payments/${RES_W032103}$`));
    await expect(page.getByRole('heading', { name: /W032103/ })).toBeVisible();
    await expect(
      page.locator('[data-testid^="transfer-out-row-"]:visible').first(),
    ).toContainText('Đã hủy');

    expect(unexpectedConsoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('deposits, invoices + company debts, vouchers (21 reasons + soft delete), and print sheets', async ({
    page,
  }) => {
    const { unexpectedConsoleErrors, pageErrors } = trackErrors(page);
    fs.mkdirSync(screenshotOutDir, { recursive: true });

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAsMinh(page);

    // 1. /deposits
    await page.goto('/deposits', { waitUntil: 'networkidle' });
    await expect(page.getByTestId('deposits-total-badge')).toBeVisible();
    for (const width of [1440, 1366]) {
      await page.setViewportSize({ width, height: 900 });
      await assertNoHorizontalOverflow(page);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.screenshot({
      path: path.join(screenshotOutDir, 'deposits-list.png'),
      fullPage: true,
    });

    await page.getByTestId('deposits-collect-btn').click();
    const collectDialog = page.getByTestId('collect-deposit-dialog');
    await collectDialog.getByTestId('collect-deposit-res-search').fill('W032103');
    await collectDialog.getByRole('combobox', { name: /Đặt phòng/ }).click();
    await page.getByRole('option', { name: /W032103/ }).click();
    await collectDialog.getByTestId('collect-deposit-amount-vnd').fill('1000000');
    await collectDialog.getByTestId('collect-deposit-submit').click();
    await expect(collectDialog).toBeHidden();

    await page.getByTestId('deposits-filter-res-code').fill('W032103');
    await page.getByTestId('deposits-apply-filter').click();

    const firstPrintDep = page.getByTestId(/^deposit-print-/).first();
    await expect(firstPrintDep).toBeVisible();
    const depCode = (await firstPrintDep.getAttribute('data-testid'))!.replace('deposit-print-', '');

    await page.getByTestId(`deposit-refund-${depCode}`).click();
    const refundDialog = page.getByTestId('refund-deposit-dialog');
    await refundDialog.getByTestId('refund-deposit-amount-vnd').fill('300000');
    await refundDialog.getByTestId('refund-deposit-submit').click();
    await expect(refundDialog).toBeHidden();
    await expect(page.getByText('700.000 ₫').first()).toBeVisible();

    await page.getByTestId(`deposit-print-${depCode}`).click();
    await expect(page.getByTestId('deposit-print-iframe')).toBeVisible();
    await expect(
      page.frameLocator('[data-testid="deposit-print-iframe"]').locator('body'),
    ).toContainText(depCode);
    await expect(
      page.frameLocator('[data-testid="deposit-print-iframe"]').locator('body'),
    ).toContainText('W032103');
    await page.screenshot({
      path: path.join(screenshotOutDir, 'deposit-print-preview.png'),
      fullPage: true,
    });
    await page.getByTestId('deposit-print-dialog-close').click();

    // 2. /invoices + Company Debts
    await page.goto('/invoices', { waitUntil: 'networkidle' });
    await expect(page.getByTestId('invoices-total-badge')).toBeVisible();
    for (const width of [1440, 1366]) {
      await page.setViewportSize({ width, height: 900 });
      await assertNoHorizontalOverflow(page);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.screenshot({
      path: path.join(screenshotOutDir, 'invoices-list.png'),
      fullPage: true,
    });

    await page.getByTestId('invoices-debts-btn').click();
    await expect(page.getByTestId('company-debts-dialog')).toBeVisible();
    await page
      .getByTestId('company-debts-dialog')
      .getByRole('button', { name: 'Đóng' })
      .first()
      .click();

    // 3. /vouchers (21 reasons, create, print preview, soft delete)
    await page.goto('/vouchers', { waitUntil: 'networkidle' });
    await expect(page.getByTestId('vouchers-reasons-count-badge')).toContainText('21');
    for (const width of [1440, 1366]) {
      await page.setViewportSize({ width, height: 900 });
      await assertNoHorizontalOverflow(page);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.screenshot({
      path: path.join(screenshotOutDir, 'vouchers-list.png'),
      fullPage: true,
    });

    await page.getByTestId('vouchers-create-btn').click();
    const vDialog = page.getByTestId('voucher-form-dialog');
    await vDialog.getByTestId('voucher-receiver-input').fill('Công ty Nước Sạch E2E');
    await vDialog.getByTestId('voucher-amount-input').fill('850000');
    await vDialog.getByTestId('voucher-form-submit').click();
    await expect(vDialog).toBeHidden();
    await expect(page.getByText('002670', { exact: true })).toBeVisible();

    await page.getByTestId('voucher-print-002670').click();
    await expect(page.getByTestId('voucher-print-iframe')).toBeVisible();
    await expect(
      page.frameLocator('[data-testid="voucher-print-iframe"]').locator('body'),
    ).toContainText('002670');
    await page.screenshot({
      path: path.join(screenshotOutDir, 'voucher-print-preview.png'),
      fullPage: true,
    });
    await page.getByTestId('voucher-print-dialog-close').click();

    await page.getByTestId('voucher-delete-002670').click();
    const delDialog = page.getByTestId('voucher-remove-dialog');
    await delDialog.getByTestId('voucher-remove-dialog-reason').fill('Xóa nháp E2E');
    await delDialog.getByTestId('voucher-remove-dialog-confirm').click();
    await expect(delDialog).toBeHidden();
    await expect(page.getByText('002670', { exact: true })).toHaveCount(0);

    await page.getByRole('combobox', { name: /Trạng thái xóa/ }).click();
    await page.getByRole('option', { name: 'Đã xóa mềm' }).click();
    await page.getByTestId('vouchers-apply-filter').click();
    await expect(page.getByText('002670', { exact: true })).toBeVisible();

    expect(unexpectedConsoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
