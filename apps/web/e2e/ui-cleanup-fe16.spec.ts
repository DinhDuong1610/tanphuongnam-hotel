import fs from 'node:fs';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const mainRepoOutbox = path.resolve(process.cwd(), '../../../../tanphuongnam/.agents/outbox/FE-16');
const screenshotDir = process.env.FE16_OUTBOX_DIR
  ? path.resolve(process.env.FE16_OUTBOX_DIR)
  : fs.existsSync(path.resolve(process.cwd(), '../../../../tanphuongnam/.agents'))
    ? mainRepoOutbox
    : path.resolve(process.cwd(), 'test-results', 'fe16-screenshots');

function trackErrors(page: Page) {
  const unexpectedConsoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      if (text.includes('401 (Unauthorized)')) return;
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

async function assertNoSevereAxeIssues(page: Page, label: string) {
  const results = await new AxeBuilder({ page }).analyze();
  const severe = results.violations.filter(
    (v) => v.impact === 'serious' || v.impact === 'critical',
  );
  expect(
    severe.map((v) => `${label}: ${v.id} (${v.impact})`),
    `Severe a11y issues on ${label}`,
  ).toEqual([]);
}

test.describe('FE-16 UI Cleanup: board header, menu, sync indicator, room visibility (MSW)', () => {
  test.setTimeout(120_000);

  test('removes board header, hides residence menu, navigates via sync icon, and toggles room visibility on /rates', async ({
    page,
  }) => {
    const { unexpectedConsoleErrors, pageErrors } = trackErrors(page);
    fs.mkdirSync(screenshotDir, { recursive: true });

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAsMinh(page);

    // 1. /frontdesk has no title/description block, keeps breadcrumbs, and excludes 801/802/9000/9001
    await expect(page.getByRole('heading', { name: 'Tiền sảnh' })).toHaveCount(0);
    await expect(page.getByText(/Sơ đồ Gantt/)).toHaveCount(0);
    await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toBeVisible();
    const grid = page.getByTestId('board-grid');
    await expect(grid.locator('[role="row"]')).toHaveCount(41);
    await expect(page.getByTestId('board-row-801')).toHaveCount(0);
    await expect(page.getByTestId('board-row-9000')).toHaveCount(0);

    // 2. Desktop nav and mobile drawer do not show "Khai báo lưu trú" group
    const nav = page.getByRole('navigation', { name: 'Điều hướng lễ tân' });
    await expect(nav.getByRole('button', { name: 'Khai báo lưu trú' })).toHaveCount(0);
    await expect(nav.getByRole('link', { name: 'Khai báo lưu trú' })).toHaveCount(0);

    await assertNoSevereAxeIssues(page, 'frontdesk-cleaned');
    await page.screenshot({
      path: path.join(screenshotDir, '01-frontdesk-board.png'),
      fullPage: false,
    });

    // 3. Header sync icon has status color, tooltip "Đồng bộ dữ liệu", and navigates to /residence/portal-sync
    const syncIndicator = page.getByTestId('portal-sync-header-indicator');
    await expect(syncIndicator).toBeVisible();
    await expect(syncIndicator).toHaveAttribute('href', '/residence/portal-sync');
    await expect(syncIndicator).toHaveAttribute('aria-label', 'Đồng bộ dữ liệu');
    await syncIndicator.hover();
    await expect(page.getByRole('tooltip', { name: 'Đồng bộ dữ liệu' })).toBeAttached();
    await expect(page.locator('[data-radix-popper-content-wrapper]').getByText('Đồng bộ dữ liệu')).toBeVisible();

    await page.screenshot({
      path: path.join(screenshotDir, '03-header-sync-icon.png'),
      fullPage: false,
    });

    await syncIndicator.click();
    await expect(page).toHaveURL(/\/residence\/portal-sync$/);
    await expect(page.getByRole('heading', { name: 'Đồng bộ dữ liệu' })).toBeVisible();

    // 4. Navigate to /rates and toggle room 401 hidden -> board no longer lists 401
    await page.getByRole('button', { name: 'Quản lý đặt phòng' }).click();
    await page.getByRole('menuitem', { name: 'Giá phòng' }).click();
    await expect(page).toHaveURL(/\/rates$/);

    const visibilitySection = page.getByTestId('room-visibility-section');
    await expect(visibilitySection).toBeVisible();
    await expect(page.getByTestId('room-visibility-summary-badge')).toHaveText(
      '40 / 44 phòng hiển thị',
    );
    await expect(page.getByTestId('room-visibility-switch-401')).toHaveAttribute(
      'data-state',
      'checked',
    );
    await expect(page.getByTestId('room-visibility-switch-801')).toHaveAttribute(
      'data-state',
      'unchecked',
    );
    await expect(page.getByTestId('room-visibility-switch-9000')).toHaveAttribute(
      'data-state',
      'unchecked',
    );

    await assertNoSevereAxeIssues(page, 'rates-room-visibility');
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: path.join(screenshotDir, '02-rates-visibility.png'),
      fullPage: true,
    });

    const patchPromise = page.waitForResponse(
      (res) =>
        res.url().includes('/api/v1/rooms/') &&
        res.url().endsWith('/visibility') &&
        res.request().method() === 'PATCH',
    );
    await page.getByTestId('room-visibility-switch-401').click();
    const patchRes = await patchPromise;
    expect(patchRes.status()).toBe(200);

    await expect(page.getByText('Đã ẩn phòng 401.')).toBeVisible();
    await expect(page.getByTestId('room-visibility-switch-401')).toHaveAttribute(
      'data-state',
      'unchecked',
    );
    await expect(page.getByTestId('room-visibility-summary-badge')).toHaveText(
      '39 / 44 phòng hiển thị',
    );

    // Navigate back to /frontdesk (client-side to keep MSW state) -> room 401 is no longer listed
    await page.getByRole('button', { name: 'Quản lý khách sạn' }).click();
    await page.getByRole('menuitem', { name: 'Tiền sảnh' }).click();
    await expect(page).toHaveURL(/\/frontdesk$/);
    await expect(page.getByTestId('board-grid')).toBeVisible();
    await expect(page.getByTestId('board-grid').locator('[role="row"]')).toHaveCount(40);
    await expect(page.getByTestId('board-row-401')).toHaveCount(0);

    // Check /availability also excludes hidden room 401
    await page.getByRole('button', { name: 'Quản lý đặt phòng' }).click();
    await page.getByRole('menuitem', { name: 'Tìm phòng trống' }).click();
    await expect(page).toHaveURL(/\/availability$/);
    await expect(page.locator('[data-testid^="book-free-room-"]').first()).toBeVisible();
    await expect(page.getByTestId('book-free-room-401')).toHaveCount(0);

    // Restore 401 visibility back on /rates
    await page.getByRole('button', { name: 'Quản lý đặt phòng' }).click();
    await page.getByRole('menuitem', { name: 'Giá phòng' }).click();
    await expect(page).toHaveURL(/\/rates$/);
    await page.getByTestId('room-visibility-switch-401').click();
    await expect(page.getByText('Đã bật hiển thị phòng 401.')).toBeVisible();
    await expect(page.getByTestId('room-visibility-switch-401')).toHaveAttribute(
      'data-state',
      'checked',
    );

    // Responsive overflow check at 390px phone viewport & mobile drawer check
    await page.setViewportSize({ width: 390, height: 844 });
    const overflowRates = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflowRates).toBe(false);
    await page.getByTestId('mobile-menu-trigger').click();
    const drawer = page.getByRole('dialog');
    await expect(drawer).toBeVisible();
    await expect(drawer.getByText('Khai báo lưu trú')).toHaveCount(0);
    await expect(drawer.getByRole('link', { name: 'Đồng bộ dữ liệu' })).toHaveCount(0);
    await page.keyboard.press('Escape');

    expect(unexpectedConsoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
