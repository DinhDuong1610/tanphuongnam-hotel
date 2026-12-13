import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const screenshotOutDir =
  process.env.SCREENSHOT_OUT_DIR || path.resolve(process.cwd(), 'test-results', 'screenshots');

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

test.describe('Check-in, Check-out, Move Room & Price-from-date (FE-06, MSW)', () => {
  test.setTimeout(60_000);

  test('check-in list: bulk rollback on missing F12, multi check-in, same-day undo, and dirty room warning', async ({
    page,
  }) => {
    const { unexpectedConsoleErrors, pageErrors } = trackErrors(page);
    fs.mkdirSync(screenshotOutDir, { recursive: true });

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAsMinh(page);

    await page.getByRole('button', { name: 'Quản lý đặt phòng' }).click();
    await page.getByRole('menuitem', { name: 'Check-in' }).click();
    await expect(page).toHaveURL(/\/check-in$/);
    await expect(page.getByText('W032103')).toBeVisible();
    await expect(page.getByText('W032104')).toBeVisible();

    for (const width of [1440, 1366]) {
      await page.setViewportSize({ width, height: 900 });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflow).toBe(false);
    }
    await page.setViewportSize({ width: 1440, height: 900 });

    await page.screenshot({
      path: path.join(screenshotOutDir, 'checkin-desktop.png'),
      fullPage: true,
    });

    // 1. Multi-select W032103 (204) + W032104 (205 missing F12) -> rollback 422
    const cb204 = page.getByRole('checkbox', { name: /00000000-0101-4000-8000-000000000004/ });
    const cb205 = page.getByRole('checkbox', { name: /00000000-0101-4000-8000-000000000005/ });
    await cb204.click();
    await cb205.click();
    await page.getByTestId('bulk-checkin-submit').click();

    const errorBanner = page.getByTestId('checkin-error-banner');
    await expect(errorBanner).toBeVisible();
    await expect(errorBanner).toContainText('205');
    await expect(errorBanner).toContainText('Số CCCD/Hộ chiếu');
    await expect(errorBanner).toContainText('Địa chỉ chi tiết');
    await expect(page.getByTestId('go-to-guests-missing-link')).toHaveAttribute(
      'href',
      '/reservations/00000000-0201-4000-8000-000000000005?tab=guests&roomId=00000000-0101-4000-8000-000000000005',
    );
    // Room 204 remained pending after rollback
    await expect(page.getByText('W032103')).toBeVisible();

    // 2. Deselect 204/205 and bulk check-in 2 rooms of B000042 (405 & 406) -> succeeds
    await cb204.click();
    await cb205.click();
    await page.getByRole('checkbox', { name: /00000000-0101-4000-8000-00000000000c/ }).click();
    await page.getByRole('checkbox', { name: /00000000-0101-4000-8000-00000000000d/ }).click();
    await page.getByTestId('bulk-checkin-submit').click();

    await expect(
      page.getByTestId('checkin-row-btn-00000000-0101-4000-8000-00000000000c'),
    ).toHaveCount(0);
    await expect(
      page.getByTestId('checkin-row-btn-00000000-0101-4000-8000-00000000000d'),
    ).toHaveCount(0);

    // 3. Switch to Checked in today -> revert 405 via confirm dialog -> re-check-in shows dirty warning
    await page.getByRole('combobox', { name: /Chế độ hiển thị/ }).click();
    await page.getByRole('option', { name: /Đã check-in hôm nay/ }).click();

    const revert405 = page.getByTestId(
      'revert-checkin-row-btn-00000000-0101-4000-8000-00000000000c',
    );
    await expect(revert405).toBeVisible();
    await revert405.click();

    const restoreConfirm = page.getByTestId('stay-restore-confirm-dialog');
    await expect(restoreConfirm).toBeVisible();
    await restoreConfirm.getByTestId('stay-restore-confirm').click();
    await expect(restoreConfirm).toBeHidden();

    await page.getByRole('combobox', { name: /Chế độ hiển thị/ }).click();
    await page.getByRole('option', { name: /Chờ check-in/ }).click();

    const checkin405 = page.getByTestId('checkin-row-btn-00000000-0101-4000-8000-00000000000c');
    await expect(checkin405).toBeVisible();
    await checkin405.click();

    const dirtyDialog = page.getByTestId('dirty-room-warning-dialog');
    await expect(dirtyDialog).toBeVisible();
    await expect(dirtyDialog).toContainText('405');
    await dirtyDialog.getByTestId('dirty-warning-confirm').click();
    await expect(dirtyDialog).toBeHidden();
    await expect(checkin405).toHaveCount(0);

    // Tablet screenshot (1024 x 768)
    await page.setViewportSize({ width: 1024, height: 768 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
    ).toBe(false);
    await page.screenshot({
      path: path.join(screenshotOutDir, 'checkin-tablet.png'),
      fullPage: true,
    });

    expect(unexpectedConsoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('check-out list: debt block with payment link, multi check-out, and same-day restore confirm', async ({
    page,
  }) => {
    const { unexpectedConsoleErrors, pageErrors } = trackErrors(page);
    fs.mkdirSync(screenshotOutDir, { recursive: true });

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAsMinh(page);

    await page.getByRole('button', { name: 'Quản lý đặt phòng' }).click();
    await page.getByRole('menuitem', { name: 'Check-out' }).click();
    await expect(page).toHaveURL(/\/check-out$/);
    await expect(page.getByText('W032109')).toBeVisible();
    await expect(page.getByText('W032101')).toBeVisible();

    // 1. Checkout unpaid room 601 (W032109) -> blocked with balance + /payments/:id link
    await page.getByTestId('checkout-row-btn-00000000-0101-4000-8000-000000000012').click();
    const errorBanner = page.getByTestId('checkout-error-banner');
    await expect(errorBanner).toBeVisible();
    await expect(errorBanner).toContainText('601');
    await expect(errorBanner).toContainText('W032109');
    await expect(errorBanner).toContainText('34.650.000 ₫');
    const payLink = page.getByTestId('checkout-payment-link');
    await expect(payLink).toHaveAttribute(
      'href',
      '/payments/00000000-0201-4000-8000-000000000010',
    );

    await page.screenshot({
      path: path.join(screenshotOutDir, 'checkout-debt-desktop.png'),
      fullPage: true,
    });

    // Click payment link -> verifies /payments/:reservationId placeholder works without 404
    await payLink.click();
    await expect(page).toHaveURL(/\/payments\/00000000-0201-4000-8000-000000000010$/);
    await expect(page.getByRole('heading', { name: 'Thanh toán / CO Bill' })).toBeVisible();

    // Return via menu to Check-out
    await page.getByRole('button', { name: 'Quản lý đặt phòng' }).click();
    await page.getByRole('menuitem', { name: 'Check-out' }).click();
    await expect(page).toHaveURL(/\/check-out$/);

    // 2. Multi-select W032101 (202) and W032102 (203) -> bulk checkout succeeds
    await page.getByRole('checkbox', { name: /00000000-0101-4000-8000-000000000002/ }).click();
    await page.getByRole('checkbox', { name: /00000000-0101-4000-8000-000000000003/ }).click();
    await page.getByTestId('bulk-checkout-submit').click();

    await expect(page.getByText('W032101')).toHaveCount(0);
    await expect(page.getByText('W032102')).toHaveCount(0);

    // 3. Switch to Checked out -> restore W032108 (502) via confirm dialog
    await page.getByRole('combobox', { name: /Bộ lọc trạng thái/ }).click();
    await page.getByRole('option', { name: /Đã check-out/ }).click();

    const restore502 = page.getByTestId(
      'restore-checkin-row-btn-00000000-0101-4000-8000-000000000010',
    );
    await expect(restore502).toBeVisible();
    await restore502.click();

    const confirmDialog = page.getByTestId('stay-restore-confirm-dialog');
    await expect(confirmDialog).toBeVisible();
    await confirmDialog.getByTestId('stay-restore-confirm').click();
    await expect(confirmDialog).toBeHidden();
    await expect(restore502).toHaveCount(0);

    // Tablet screenshot (1024 x 768)
    await page.getByRole('combobox', { name: /Bộ lọc trạng thái/ }).click();
    await page.getByRole('option', { name: /Đang ở/ }).click();
    await page.setViewportSize({ width: 1024, height: 768 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
    ).toBe(false);
    await page.screenshot({
      path: path.join(screenshotOutDir, 'checkout-tablet.png'),
      fullPage: true,
    });

    expect(unexpectedConsoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('frontdesk action bar: price-from-date preview & payload, check-in, move 409, and board update', async ({
    page,
  }) => {
    const { unexpectedConsoleErrors, pageErrors } = trackErrors(page);
    fs.mkdirSync(screenshotOutDir, { recursive: true });

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAsMinh(page);

    // Select W032103 (room 204, EXP_ARRIVAL, CONFIRMED)
    const seg204 = page.getByTestId('board-segment-00000000-0101-4000-8000-000000000004');
    await seg204.click();

    const actionBar = page.getByTestId('board-action-bar');
    await expect(actionBar).toBeVisible();
    await expect(actionBar.getByTestId('action-checkIn')).toBeEnabled();
    await expect(actionBar.getByTestId('action-moveRoom')).toBeEnabled();
    await expect(actionBar.getByTestId('action-updateRate')).toBeEnabled();

    // 1. Open Change Price From Date X dialog from frontdesk action bar
    await actionBar.getByTestId('action-updateRate').click();
    const repriceDialog = page.getByTestId('reprice-from-date-dialog');
    await expect(repriceDialog).toBeVisible();

    const nightPills = repriceDialog.locator('[data-testid^="reprice-night-pill-"]');
    await expect(nightPills).toHaveCount(3);
    const secondNightTestId = await nightPills.nth(1).getAttribute('data-testid');
    const secondNightDate = secondNightTestId!.replace('reprice-night-pill-', '');
    await nightPills.nth(1).click();

    await repriceDialog.getByTestId('reprice-vnd-input').fill('1500000');
    await expect(repriceDialog.getByTestId('reprice-old-total')).toHaveText('3.870.000 ₫');
    await expect(repriceDialog.getByTestId('reprice-new-total')).toHaveText('4.290.000 ₫');
    await expect(repriceDialog.getByTestId('reprice-delta')).toHaveText('+420.000 ₫');

    await page.screenshot({
      path: path.join(screenshotOutDir, 'reprice-dialog-desktop.png'),
      fullPage: true,
    });

    const patchPromise = page.waitForRequest(
      (req) =>
        req.method() === 'PATCH' &&
        req.url().includes('/api/v1/reservation-rooms/00000000-0101-4000-8000-000000000004'),
    );
    await repriceDialog.getByTestId('reprice-submit').click();
    const patchReq = await patchPromise;
    const patchPayload = patchReq.postDataJSON() as Record<string, unknown>;
    expect(patchPayload.priceFromDate).toBe(secondNightDate);
    expect(patchPayload.priceVnd).toBe(1_500_000);
    await expect(repriceDialog).toBeHidden();

    // 2. Check-in W032103 directly from Frontdesk Action Bar
    await actionBar.getByTestId('action-checkIn').click();
    await expect(actionBar.getByTestId('action-checkOut')).toBeEnabled();
    await expect(actionBar.getByTestId('action-checkIn')).toBeDisabled();

    // 3. Move room: test 409 occupied target error then move successfully to 304 -> board updates
    await actionBar.getByTestId('action-moveRoom').click();
    const moveDialog = page.getByTestId('move-room-dialog');
    await expect(moveDialog).toBeVisible();

    await moveDialog.getByRole('combobox', { name: /Phòng đích/ }).click();
    await page.getByRole('option', { name: /Phòng 504/ }).click();

    // Simulate concurrent check-in on room 504 via MSW
    const occupiedOk = await page.evaluate(async () => {
      const catRes = await fetch('/api/v1/catalog');
      const cat = (await catRes.json()) as {
        rooms: Array<{ id: string; number: string; roomClassId: string }>;
        paymentMethods: Array<{ id: string }>;
        priceTypes: Array<{ id: string; isFoc: boolean }>;
      };
      const room504 = cat.rooms.find((r) => r.number === '504');
      const stdPrice = cat.priceTypes.find((p) => !p.isFoc) ?? cat.priceTypes[0];
      if (!room504 || !stdPrice || !cat.paymentMethods[0]) return false;

      const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });
      const depDate = new Date(Date.now() + 2 * 86_400_000).toLocaleDateString('en-CA', {
        timeZone: 'Asia/Ho_Chi_Minh',
      });

      const res = await fetch('/api/v1/reservations/individual', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          paymentMethodId: cat.paymentMethods[0].id,
          confirmed: true,
          checkInNow: true,
          room: {
            priceTypeId: stdPrice.id,
            roomClassId: room504.roomClassId,
            roomId: room504.id,
            arrivalAt: `${today}T14:00:00+07:00`,
            departureAt: `${depDate}T12:00:00+07:00`,
            guests: [
              {
                isRepresentative: true,
                guest: {
                  fullName: 'Khách Vừa Check-in 504',
                  gender: 'MALE',
                  isAdult: true,
                  dob: '1990-01-01',
                  nationalityIso3: 'VNM',
                  idType: 'CCCD',
                  idNumber: '048090001234',
                  addressLine: '10 Lê Duẩn',
                  ward: 'Phường Hải Châu 1',
                  province: 'Đà Nẵng',
                },
              },
            ],
          },
        }),
      });
      return res.ok;
    });
    expect(occupiedOk).toBe(true);

    await moveDialog.getByTestId('move-reason-input').fill('Khách yêu cầu phòng tầng cao hơn');
    await moveDialog.getByTestId('move-room-submit').click();

    await expect(moveDialog.getByTestId('move-room-error')).toContainText(
      'Không thể chuyển phòng vì phòng đích đang có khách ở hoặc bị trùng lịch.',
    );
    await page.screenshot({
      path: path.join(screenshotOutDir, 'move-room-409-desktop.png'),
      fullPage: true,
    });

    // Pick free room 304 and complete move -> board row 304 gets W032103
    await moveDialog.getByRole('combobox', { name: /Phòng đích/ }).click();
    await page.getByRole('option', { name: /Phòng 304/ }).click();
    await moveDialog.getByTestId('move-room-submit').click();
    await expect(moveDialog).toBeHidden();

    await expect(page.getByTestId('board-row-304')).toContainText('Trần Thị Bích Ngọc');
    await expect(page.getByTestId('board-row-204')).not.toContainText('Lê Thị Hương');
    await expect(page.getByTestId('board-row-204').locator('[data-hk-status="DIRTY"]')).toBeVisible();
    await page.screenshot({
      path: path.join(screenshotOutDir, 'frontdesk-moved-desktop.png'),
      fullPage: true,
    });

    expect(unexpectedConsoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
