import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';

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

async function expectTouchTargetAtLeast44(locator: Locator, checkWidth = false) {
  const box = await locator.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.height).toBeGreaterThanOrEqual(44);
  if (checkWidth) {
    expect(box!.width).toBeGreaterThanOrEqual(44);
  }
}

test.describe('Housekeeping screen (FE-08, MSW)', () => {
  test.setTimeout(60_000);

  test('supports filters, clean-floor excluding locked, bulk update, 409 conflicts, tablet touch targets, and frontdesk sync', async ({
    page,
  }) => {
    const { unexpectedConsoleErrors, pageErrors } = trackErrors(page);
    fs.mkdirSync(screenshotOutDir, { recursive: true });

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAsMinh(page);

    // Navigate via Hotel Management -> Buồng phòng
    await page.getByRole('button', { name: 'Quản lý khách sạn' }).click();
    await page.getByRole('menuitem', { name: 'Buồng phòng' }).click();
    await expect(page).toHaveURL(/\/housekeeping$/);
    await expect(page.getByTestId('hk-floor-section-2')).toBeVisible();
    await page.waitForLoadState('networkidle');

    // Check desktop metadata & zero horizontal overflow
    const card202 = page.getByTestId('hk-room-card-202');
    await expect(card202).toHaveAttribute('data-hk-status', 'DIRTY');
    await expect(card202).toHaveAttribute('data-occupancy', 'IN_HOUSE');
    await expect(card202).toContainText('Nguyễn Văn An');
    await expect(page.getByTestId('hk-counter-DIRTY')).toHaveText('3');
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
    ).toBe(false);

    await page.screenshot({
      path: path.join(screenshotOutDir, 'housekeeping-desktop.png'),
      fullPage: true,
    });

    // Tablet viewport (1024x768) touch target >= 44px & zero horizontal overflow
    await page.setViewportSize({ width: 1024, height: 768 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
    ).toBe(false);
    await expectTouchTargetAtLeast44(page.getByTestId('hk-filter-status-DIRTY'));
    await expectTouchTargetAtLeast44(page.getByTestId('clean-floor-btn-3'));
    await expectTouchTargetAtLeast44(page.getByTestId('hk-edit-status-306'));
    await expectTouchTargetAtLeast44(page.getByTestId('hk-quick-clean-202'));
    await expectTouchTargetAtLeast44(
      page.locator('label', { has: page.getByTestId('hk-room-select-306') }),
      true,
    );
    await page.screenshot({
      path: path.join(screenshotOutDir, 'housekeeping-tablet.png'),
      fullPage: true,
    });

    // Return to desktop for multi-step workflow
    await page.setViewportSize({ width: 1440, height: 900 });

    // Prepare Floor 3: lock 306 and mark 305 DIRTY (303 is CLEANING, 307 is REPAIR)
    await page.getByTestId('hk-edit-status-306').click();
    const lock306Dialog = page.getByTestId('hk-room-status-dialog');
    await lock306Dialog.getByTestId('hk-status-option-LOCKED').click();
    await lock306Dialog.getByTestId('hk-status-note-input').fill('Khóa kiểm tra khóa cửa');
    await lock306Dialog.getByTestId('hk-status-submit-btn').click();
    await expect(lock306Dialog).toBeHidden();
    await expect(page.getByTestId('hk-room-card-306')).toHaveAttribute('data-hk-status', 'LOCKED');

    await page.getByTestId('hk-edit-status-305').click();
    const dirty305Dialog = page.getByTestId('hk-room-status-dialog');
    await dirty305Dialog.getByTestId('hk-status-option-DIRTY').click();
    await dirty305Dialog.getByTestId('hk-status-submit-btn').click();
    await expect(dirty305Dialog).toBeHidden();
    await expect(page.getByTestId('hk-room-card-305')).toHaveAttribute('data-hk-status', 'DIRTY');

    // Clean Floor 3: confirm dialog lists 303 & 305 to clean, 306 & 307 untouched
    await page.getByTestId('clean-floor-btn-3').click();
    const cleanFloorDialog = page.getByTestId('clean-floor-dialog');
    await expect(cleanFloorDialog.getByTestId('clean-floor-target-rooms')).toContainText('303');
    await expect(cleanFloorDialog.getByTestId('clean-floor-target-rooms')).toContainText('305');
    await expect(cleanFloorDialog.getByTestId('clean-floor-untouched-rooms')).toContainText('306');
    await expect(cleanFloorDialog.getByTestId('clean-floor-untouched-rooms')).toContainText('307');
    await cleanFloorDialog.getByTestId('clean-floor-confirm-btn').click();
    await expect(cleanFloorDialog).toBeHidden();

    await expect(page.getByTestId('hk-room-card-303')).toHaveAttribute('data-hk-status', 'CLEAN');
    await expect(page.getByTestId('hk-room-card-305')).toHaveAttribute('data-hk-status', 'CLEAN');
    await expect(page.getByTestId('hk-room-card-306')).toHaveAttribute('data-hk-status', 'LOCKED');
    await expect(page.getByTestId('hk-room-card-307')).toHaveAttribute('data-hk-status', 'REPAIR');

    // Bulk select 3 rooms (401, 402, 403) and set to CLEANING
    await page.getByTestId('hk-room-select-401').click();
    await page.getByTestId('hk-room-select-402').click();
    await page.getByTestId('hk-room-select-403').click();
    const bulkBar = page.getByTestId('hk-bulk-bar');
    await expect(bulkBar).toContainText('Đã chọn 3 phòng');
    await bulkBar.getByRole('combobox', { name: /Trạng thái áp dụng/ }).click();
    await page.getByRole('option', { name: 'Đang dọn' }).click();
    await bulkBar.getByTestId('hk-bulk-apply-btn').click();
    await expect(bulkBar).toBeHidden();

    await expect(page.getByTestId('hk-room-card-401')).toHaveAttribute('data-hk-status', 'CLEANING');
    await expect(page.getByTestId('hk-room-card-402')).toHaveAttribute('data-hk-status', 'CLEANING');
    await expect(page.getByTestId('hk-room-card-403')).toHaveAttribute('data-hk-status', 'CLEANING');

    // Bulk LOCKED including 202 (IN_HOUSE W032101) -> 409 conflict lists W032101 and rolls back 401
    await page.getByTestId('hk-room-select-401').click();
    await page.getByTestId('hk-room-select-202').click();
    const conflictBar = page.getByTestId('hk-bulk-bar');
    await conflictBar.getByRole('combobox', { name: /Trạng thái áp dụng/ }).click();
    await page.getByRole('option', { name: 'Khóa phòng' }).click();
    await conflictBar.getByTestId('hk-bulk-apply-btn').click();

    const conflictBanner = page.getByTestId('hk-conflict-banner');
    await expect(conflictBanner).toBeVisible();
    await expect(conflictBanner).toContainText('W032101');
    await expect(page.getByTestId('hk-room-card-401')).toHaveAttribute('data-hk-status', 'CLEANING');
    await page.screenshot({
      path: path.join(screenshotOutDir, 'housekeeping-conflict-409.png'),
      fullPage: true,
    });
    await conflictBar.getByTestId('hk-bulk-clear-btn').click();

    // Navigate back to /frontdesk and verify Frontdesk board reflects new HK statuses
    await page.getByRole('button', { name: 'Quản lý khách sạn' }).click();
    await page.getByRole('menuitem', { name: 'Tiền sảnh' }).click();
    await expect(page).toHaveURL(/\/frontdesk$/);
    await expect(page.getByTestId('board-grid')).toBeVisible();
    await expect(
      page.getByTestId('board-row-306').locator('[data-hk-status="LOCKED"]'),
    ).toBeVisible();
    await expect(
      page.getByTestId('board-row-303').locator('[data-hk-status="CLEAN"]'),
    ).toBeVisible();
    await expect(
      page.getByTestId('board-row-401').locator('[data-hk-status="CLEANING"]'),
    ).toBeVisible();

    expect(unexpectedConsoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
