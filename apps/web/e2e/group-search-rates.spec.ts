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

test.describe('Group Reservation, Search, Assignment, Availability & Room Rates (FE-05, MSW)', () => {
  test.setTimeout(60_000);

  test('creates 2-class group, auto-assigns rooms, and handles 409 ROOM_OVERLAP', async ({
    page,
  }) => {
    const { unexpectedConsoleErrors, pageErrors } = trackErrors(page);
    fs.mkdirSync(screenshotOutDir, { recursive: true });

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAsMinh(page);

    // 1. Group Reservation Form (/reservations/new?kind=group)
    await page.goto('/reservations/new?kind=group', { waitUntil: 'networkidle' });
    await expect(page.getByTestId('group-name-input')).toBeVisible();
    await page.getByTestId('group-name-input').fill('Đoàn Công Nghệ Đà Nẵng');

    for (const width of [1440, 1366]) {
      await page.setViewportSize({ width, height: 900 });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflow).toBe(false);
    }
    await page.setViewportSize({ width: 1440, height: 900 });

    await page.screenshot({
      path: path.join(screenshotOutDir, 'group-info-desktop.png'),
      fullPage: true,
    });

    // Switch to Tab Chọn phòng: add 2nd room class line, increment line 0 -> total 3 rooms
    await page.getByTestId('group-tab-rooms').click();
    await page.getByTestId('add-group-line-button').click();
    const line0 = page.getByTestId('group-line-0');
    await line0.getByRole('button', { name: 'Tăng' }).first().click();
    await expect(page.getByTestId('group-summary-total-rooms')).toHaveText('3');

    await page.screenshot({
      path: path.join(screenshotOutDir, 'group-rooms-desktop.png'),
      fullPage: true,
    });

    // Tablet viewport check
    await page.setViewportSize({ width: 1024, height: 768 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
    ).toBe(false);
    await page.screenshot({
      path: path.join(screenshotOutDir, 'group-tablet.png'),
      fullPage: true,
    });
    await page.setViewportSize({ width: 1440, height: 900 });

    // Confirm & submit group -> redirects to /frontdesk with B... toast
    await page.getByTestId('group-flag-confirmed').click();
    await page.getByTestId('submit-group-reservation').click();
    await expect(page).toHaveURL(/\/frontdesk$/);
    const toastMsg = page.getByText(/Tạo đặt đoàn B\d+ thành công/).first();
    await expect(toastMsg).toBeVisible();
    const toastText = (await toastMsg.textContent()) ?? '';
    const codeMatch = toastText.match(/B\d+/);
    expect(codeMatch).not.toBeNull();
    const createdCode = codeMatch![0];

    // 2. Navigate client-side (preserving MSW state) to Search /reservations & open B... detail
    await page.getByRole('button', { name: 'Quản lý đặt phòng' }).click();
    await page.getByRole('menuitem', { name: 'Tìm kiếm đặt phòng' }).click();
    await expect(page).toHaveURL(/\/reservations$/);
    await expect(page.getByTestId('search-total-badge')).toBeVisible();
    await page.getByTestId('search-code-input').fill(createdCode);
    await page.getByTestId('search-submit-button').click();
    await expect(page.getByTestId('search-total-badge')).toContainText('3');

    await page.getByRole('link', { name: createdCode }).first().click();
    await expect(page).toHaveURL(/\/reservations\/[^/]+$/);
    await page.getByTestId('detail-tab-assign').click();
    await expect(page.getByTestId('detail-unassigned-badge')).toHaveText('3');

    // Auto-assign all 3 rooms
    await page.getByTestId('auto-assign-button').click();
    await expect(page.getByTestId('all-assigned-banner')).toBeVisible();
    await expect(page.getByTestId('detail-unassigned-badge')).toHaveCount(0);

    await page.screenshot({
      path: path.join(screenshotOutDir, 'detail-assign-desktop.png'),
      fullPage: true,
    });

    // 3. Test 409 ROOM_OVERLAP error handling on manual assign (seeded B000043 unassigned slot #2)
    await page.goto('/reservations/00000000-0202-4000-8000-000000000002?tab=assign', {
      waitUntil: 'networkidle',
    });
    await expect(page.getByTestId('auto-assign-button')).toBeVisible();

    await page.getByRole('combobox', { name: /Phòng đặt #2/ }).click();
    const firstOption = page.getByRole('option').first();
    const optionText = (await firstOption.textContent()) ?? '';
    const roomNumMatch = optionText.match(/Phòng\s+(\d+)/);
    expect(roomNumMatch).not.toBeNull();
    const pickedRoomNumber = roomNumMatch![1];
    await firstOption.click();

    // Simulate concurrent booking on the same room & dates via MSW so manual assign returns real 409 ROOM_OVERLAP
    const conflictBooked = await page.evaluate(async (targetRoomNumber) => {
      const [catRes, detailRes] = await Promise.all([
        fetch('/api/v1/catalog'),
        fetch('/api/v1/reservations/00000000-0202-4000-8000-000000000002'),
      ]);
      const cat = (await catRes.json()) as {
        rooms: Array<{ id: string; number: string; roomClassId: string }>;
        paymentMethods: Array<{ id: string }>;
        priceTypes: Array<{ id: string; isFoc: boolean }>;
      };
      const detail = (await detailRes.json()) as {
        rooms: Array<{ arrivalAt: string; departureAt: string }>;
      };
      const targetSlot = detail.rooms[1] ?? detail.rooms[0];
      const targetRoom = cat.rooms.find((r) => r.number === targetRoomNumber);
      const stdPriceType = cat.priceTypes.find((p) => !p.isFoc) ?? cat.priceTypes[0];
      if (!targetSlot || !targetRoom || !stdPriceType || !cat.paymentMethods[0]) return false;
      const createRes = await fetch('/api/v1/reservations/individual', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          paymentMethodId: cat.paymentMethods[0].id,
          confirmed: true,
          room: {
            priceTypeId: stdPriceType.id,
            roomClassId: targetRoom.roomClassId,
            roomId: targetRoom.id,
            arrivalAt: targetSlot.arrivalAt,
            departureAt: targetSlot.departureAt,
          },
        }),
      });
      return createRes.ok;
    }, pickedRoomNumber);
    expect(conflictBooked).toBe(true);

    await page.getByTestId('assign-submit-1').click();
    await expect(page.getByTestId('assign-error-banner')).toContainText(
      `Phòng ${pickedRoomNumber} bị trùng lịch`,
    );

    expect(unexpectedConsoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('validates missing F12 fields on check-in and completes check-in and check-out', async ({
    page,
  }) => {
    const { unexpectedConsoleErrors, pageErrors } = trackErrors(page);
    fs.mkdirSync(screenshotOutDir, { recursive: true });

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAsMinh(page);

    // W032104 missing CCCD & addressLine -> 422
    await page.goto('/reservations/00000000-0201-4000-8000-000000000005?tab=stay', {
      waitUntil: 'networkidle',
    });
    await page.getByTestId('room-checkin-0').click();
    await expect(page.getByTestId('stay-error-banner')).toContainText('Số CCCD/Hộ chiếu');
    await expect(page.getByTestId('stay-error-banner')).toContainText('Địa chỉ chi tiết');

    await page.screenshot({
      path: path.join(screenshotOutDir, 'detail-stay-error-desktop.png'),
      fullPage: true,
    });

    await page.getByTestId('go-to-guests-missing-btn').click();
    await expect(page.getByTestId('guest-id-number-0')).toHaveAttribute('aria-invalid', 'true');

    // W032103 complete F12 -> check-in succeeds
    await page.goto('/reservations/00000000-0201-4000-8000-000000000004?tab=stay', {
      waitUntil: 'networkidle',
    });
    await page.getByTestId('room-checkin-0').click();
    await expect(page.getByTestId('room-status-badge-0')).toHaveText('Đang ở');

    // W032101 paid in full -> check-out succeeds
    await page.goto('/reservations/00000000-0201-4000-8000-000000000002?tab=stay', {
      waitUntil: 'networkidle',
    });
    await page.getByTestId('room-checkout-0').click();
    await expect(page.getByTestId('room-status-badge-0')).toHaveText('Đã trả phòng');

    expect(unexpectedConsoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('searches reservations with pagination and opens availability dialog & standalone page', async ({
    page,
  }) => {
    const { unexpectedConsoleErrors, pageErrors } = trackErrors(page);
    fs.mkdirSync(screenshotOutDir, { recursive: true });

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAsMinh(page);

    await page.goto('/reservations', { waitUntil: 'networkidle' });
    await expect(page.getByTestId('search-total-badge')).toBeVisible();

    await page.screenshot({
      path: path.join(screenshotOutDir, 'reservations-search-desktop.png'),
      fullPage: true,
    });

    // Pagination next page
    await page.getByRole('button', { name: 'Sau' }).click();
    await expect(page.getByText('Trang 2 /')).toBeVisible();

    // Open Availability <dialog>
    await page.getByTestId('open-availability-dialog').click();
    const availDialog = page.getByTestId('availability-dialog');
    await expect(availDialog).toBeVisible();
    await expect(availDialog.getByText('TWJUI').first()).toBeVisible();

    await page.screenshot({
      path: path.join(screenshotOutDir, 'availability-dialog-desktop.png'),
      fullPage: true,
    });
    await page.keyboard.press('Escape');
    await expect(availDialog).toBeHidden();

    // Tablet search screenshot
    await page.setViewportSize({ width: 1024, height: 768 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
    ).toBe(false);
    await page.screenshot({
      path: path.join(screenshotOutDir, 'reservations-search-tablet.png'),
      fullPage: true,
    });

    // Standalone /availability route smoke check
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/availability', { waitUntil: 'networkidle' });
    await expect(page.getByText('TWJUI').first()).toBeVisible();

    expect(unexpectedConsoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('edits room rates inline with confirmation dialog and cancel rollback', async ({
    page,
  }) => {
    const { unexpectedConsoleErrors, pageErrors } = trackErrors(page);
    fs.mkdirSync(screenshotOutDir, { recursive: true });

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAsMinh(page);

    await page.goto('/rates', { waitUntil: 'networkidle' });
    await expect(page.getByTestId('rate-row-TWJUI')).toBeVisible();
    await expect(page.getByTestId('rate-vnd-value-TWJUI')).toHaveText('1.090.000 ₫');

    await page.getByTestId('edit-rate-TWJUI').click();
    await page.getByTestId('rate-vnd-input-TWJUI').fill('1150000');
    await page.getByTestId('rate-usd-input-TWJUI').fill('48.00');
    await page.getByTestId('save-rate-TWJUI').click();

    await expect(page.getByTestId('confirm-rate-dialog')).toBeVisible();
    await page.getByTestId('confirm-rate-cancel').click();
    await expect(page.getByTestId('confirm-rate-dialog')).toBeHidden();
    await page.getByTestId('cancel-rate-TWJUI').click();
    await expect(page.getByTestId('rate-vnd-value-TWJUI')).toHaveText('1.090.000 ₫');

    await page.getByTestId('edit-rate-TWJUI').click();
    await page.getByTestId('rate-vnd-input-TWJUI').fill('1150000');
    await page.getByTestId('rate-usd-input-TWJUI').fill('48.00');
    await page.getByTestId('save-rate-TWJUI').click();
    await page.getByTestId('confirm-rate-submit').click();

    await expect(page.getByTestId('rate-vnd-value-TWJUI')).toHaveText('1.150.000 ₫');
    await expect(page.getByTestId('rate-usd-value-TWJUI')).toHaveText('$48.00');

    await page.screenshot({
      path: path.join(screenshotOutDir, 'rates-desktop.png'),
      fullPage: true,
    });

    await page.setViewportSize({ width: 1024, height: 768 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
    ).toBe(false);
    await page.screenshot({
      path: path.join(screenshotOutDir, 'rates-tablet.png'),
      fullPage: true,
    });

    expect(unexpectedConsoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
