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

function addDaysHotelDisplay(days: number): string {
  const target = new Date(Date.now() + days * 86_400_000).toLocaleDateString('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
  });
  const [yyyy, mm, dd] = target.split('-');
  return `${dd}/${mm}/${yyyy}`;
}

test.describe('Edit stays, single-request /stays feed & IN_HOUSE lock (FE-06b, MSW)', () => {
  test.setTimeout(60_000);

  test('uses single GET /stays request on check-in/out, edits CONFIRMED room with quote preview, and locks IN_HOUSE room', async ({
    page,
  }) => {
    const { unexpectedConsoleErrors, pageErrors } = trackErrors(page);
    fs.mkdirSync(screenshotOutDir, { recursive: true });

    const completedResponses: Array<{ method: string; pathAndQuery: string; status: number }> = [];
    page.on('response', (res) => {
      const req = res.request();
      const url = new URL(req.url());
      if (url.pathname.startsWith('/api/v1/')) {
        completedResponses.push({
          method: req.method(),
          pathAndQuery: `${req.method()} ${url.pathname}${url.search}`,
          status: res.status(),
        });
      }
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAsMinh(page);

    // 1. Check-in page uses GET /stays?mode=arrivals and 0 N+1 reservation detail fetches
    completedResponses.length = 0;
    await page.getByRole('button', { name: 'Quản lý đặt phòng' }).click();
    await page.getByRole('menuitem', { name: 'Check-in' }).click();
    await expect(page).toHaveURL(/\/check-in$/);
    await expect(page.getByText('W032103')).toBeVisible();

    const ciStays = completedResponses.filter((entry) =>
      entry.pathAndQuery.startsWith('GET /api/v1/stays?mode=arrivals'),
    );
    const ciDetails = completedResponses.filter((entry) =>
      /^GET \/api\/v1\/reservations\/[^/?]+$/.test(entry.pathAndQuery),
    );
    expect(ciStays.length).toBeGreaterThanOrEqual(1);
    expect(ciStays.length).toBeLessThanOrEqual(2); // React StrictMode in next dev may mount twice
    expect(ciDetails).toHaveLength(0);

    // 2. Check-out page uses GET /stays?mode=in-house and 0 N+1 reservation detail fetches
    completedResponses.length = 0;
    await page.getByRole('button', { name: 'Quản lý đặt phòng' }).click();
    await page.getByRole('menuitem', { name: 'Check-out' }).click();
    await expect(page).toHaveURL(/\/check-out$/);
    await expect(page.getByText('W032109')).toBeVisible();

    const coStays = completedResponses.filter((entry) =>
      entry.pathAndQuery.startsWith('GET /api/v1/stays?mode=in-house'),
    );
    const coDetails = completedResponses.filter((entry) =>
      /^GET \/api\/v1\/reservations\/[^/?]+$/.test(entry.pathAndQuery),
    );
    expect(coStays.length).toBeGreaterThanOrEqual(1);
    expect(coStays.length).toBeLessThanOrEqual(2);
    expect(coDetails).toHaveLength(0);

    // 3. Edit CONFIRMED room on W032103 -> extend stay from 3 to 4 nights, capture desktop & tablet dialog screenshots
    await page.goto('/reservations/00000000-0201-4000-8000-000000000004', {
      waitUntil: 'networkidle',
    });
    await page.getByTestId('overview-edit-room-0').click();
    const editDialog = page.getByTestId('edit-room-dialog');
    await expect(editDialog).toBeVisible();

    const depDateInput = editDialog.locator('#edit-room-departure-date');
    await depDateInput.fill(addDaysHotelDisplay(4));
    await expect(editDialog.getByTestId('edit-room-new-total')).toContainText('5.160.000 ₫');

    // Assigned room class change blocks Save with hint, then revert back to SUIKIN
    await editDialog.getByRole('combobox', { name: /Hạng phòng/ }).click();
    await page.getByRole('option', { name: /KINDB/ }).click();
    await expect(editDialog.getByTestId('edit-room-class-warning')).toContainText(
      'Chuyển phòng hoặc bỏ gán trước',
    );
    await expect(editDialog.getByTestId('edit-room-submit')).toBeDisabled();
    await editDialog.getByRole('combobox', { name: /Hạng phòng/ }).click();
    await page.getByRole('option', { name: /SUIKIN/ }).click();
    await expect(editDialog.getByTestId('edit-room-submit')).toBeEnabled();

    await page.screenshot({
      path: path.join(screenshotOutDir, 'edit-room-desktop.png'),
      fullPage: true,
    });

    await page.setViewportSize({ width: 1024, height: 768 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
    ).toBe(false);
    await page.screenshot({
      path: path.join(screenshotOutDir, 'edit-room-tablet.png'),
      fullPage: true,
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await editDialog.getByTestId('edit-room-submit').click();
    await expect(editDialog).toBeHidden();
    await expect(page.getByText('5.160.000 ₫').first()).toBeVisible();

    // 4. Verify IN_HOUSE room locks dates/class/occupancy with hint on W032101
    await page.goto('/reservations/00000000-0201-4000-8000-000000000002', {
      waitUntil: 'networkidle',
    });
    await page.getByTestId('overview-edit-room-0').click();
    const inHouseDialog = page.getByTestId('edit-room-dialog');
    await expect(inHouseDialog.getByTestId('edit-room-inhouse-lock')).toContainText(
      'dùng Chuyển phòng / Đổi giá từ ngày',
    );
    await expect(inHouseDialog.locator('#edit-room-arrival-date')).toBeDisabled();
    await expect(inHouseDialog.locator('#edit-room-departure-date')).toBeDisabled();
    await expect(inHouseDialog.getByTestId('edit-room-submit')).toBeDisabled();
    await inHouseDialog.getByRole('button', { name: 'Hủy' }).click();
    await expect(inHouseDialog).toBeHidden();

    // 5. Open Registration Card server HTML preview from reservation room detail
    await page.getByTestId('overview-registration-card-0').click();
    const regDialog = page.getByTestId('registration-card-print-dialog');
    await expect(regDialog).toBeVisible();
    const regIframe = regDialog.getByTestId('registration-card-print-iframe');
    await expect(regIframe).toBeVisible();
    await expect(regIframe).toHaveAttribute('sandbox', 'allow-same-origin allow-modals');
    await expect(
      regDialog.frameLocator('[data-testid="registration-card-print-iframe"]').locator('body'),
    ).toContainText('W032101');
    await regDialog.getByTestId('registration-card-print-dialog-close').click();

    expect(unexpectedConsoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
