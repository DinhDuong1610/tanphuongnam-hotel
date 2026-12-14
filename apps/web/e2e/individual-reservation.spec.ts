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
      if (text.includes('401 (Unauthorized)')) {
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

test.describe('Individual Reservation Form (FE-04, MSW enabled)', () => {
  test('prefills from frontdesk drag, manages guests + FOC/fixed pricing + quick company, submits to /frontdesk, and captures screenshots', async ({
    page,
  }) => {
    const { unexpectedConsoleErrors, pageErrors } = trackErrors(page);
    fs.mkdirSync(screenshotOutDir, { recursive: true });

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAsMinh(page);

    // 1. Drag-select 3 empty cells on room 201 -> opens /reservations/new?kind=individual&roomId&from&to
    const row201Cells = page.getByTestId('board-row-201').locator('[data-occupied="false"]');
    const firstCell = row201Cells.nth(1);
    const thirdCell = row201Cells.nth(3);

    const fromDate = await firstCell.getAttribute('data-date');
    const fourthDate = await row201Cells.nth(4).getAttribute('data-date');

    const boxStart = await firstCell.boundingBox();
    const boxEnd = await thirdCell.boundingBox();
    expect(boxStart).not.toBeNull();
    expect(boxEnd).not.toBeNull();

    await page.mouse.move(boxStart!.x + boxStart!.width / 2, boxStart!.y + boxStart!.height / 2);
    await page.mouse.down();
    await page.mouse.move(boxEnd!.x + boxEnd!.width / 2, boxEnd!.y + boxEnd!.height / 2, {
      steps: 6,
    });
    await page.mouse.up();

    await expect(page).toHaveURL(
      new RegExp(`/reservations/new\\?kind=individual&roomId=.*&from=${fromDate}&to=${fourthDate}`),
    );

    // 2. Verify prefilled stay, room 201, 3 nights, and initial quote 3.270.000
    await expect(page.getByTestId('stay-nights-badge')).toHaveText('3 đêm');
    await expect(page.getByTestId('summary-total-vnd')).toHaveText('3.270.000 ₫');
    await expect(page.getByLabel(/Hạng phòng/)).toContainText('TWJUI');
    await expect(page.getByLabel(/Phòng cụ thể/)).toContainText('Phòng 201');

    // Quick-add company via dialog
    await page.getByTestId('open-quick-company').click();
    await page.getByLabel(/Mã công ty/).fill('SUNTOUR');
    await page.getByLabel(/Tên công ty/).fill('Công ty Du Lịch Mặt Trời');
    await page.getByTestId('quick-company-submit').click();
    await expect(page.getByLabel(/Công ty \/ Nguồn khách/)).toContainText(
      'Công ty Du Lịch Mặt Trời',
    );

    // Check zero overflow at 1440 & 1366
    for (const width of [1440, 1366]) {
      await page.setViewportSize({ width, height: 900 });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflow).toBe(false);
    }
    await page.setViewportSize({ width: 1440, height: 900 });

    await page.screenshot({
      path: path.join(screenshotOutDir, 'individual-info-desktop.png'),
      fullPage: true,
    });

    // 3. Submit without guests -> switches to Tab Khách and shows required error
    await page.getByTestId('submit-individual-reservation').click();
    await expect(page.getByTestId('guests-list-error')).toBeVisible();

    // Search old guest profile and add 1st guest
    await page.getByTestId('guest-search-input').fill('Nguyễn Văn An');
    const results = page.getByTestId('guest-search-results');
    await expect(results).toBeVisible();
    await results.getByTestId('pick-guest-00000000-0301-4000-8000-000000000001').click();

    // Add 2nd guest manually and mark 1st guest as representative
    await page.getByTestId('add-guest-button').click();
    await page.getByTestId('guest-fullname-1').fill('Trần Thị Bình');
    await page.getByTestId('guest-rep-checkbox-0').click();
    await expect(page.getByTestId('guests-list-error')).toBeHidden();

    await page.screenshot({
      path: path.join(screenshotOutDir, 'individual-guests-desktop.png'),
      fullPage: true,
    });

    // 4. Switch to Pricing tab: test FOC -> total 0, then CB + fixed price 950.000 + 10%
    await page.getByTestId('tab-pricing').click();
    await page.getByLabel(/Loại giá/).click();
    await page.getByRole('option', { name: /FOC/ }).click();
    await expect(page.getByTestId('foc-notice')).toBeVisible();
    await expect(page.getByTestId('summary-total-vnd')).toHaveText('0 ₫');
    await expect(page.getByTestId('fixed-price-switch')).toHaveCount(0);

    await page.getByLabel(/Loại giá/).click();
    await page.getByRole('option', { name: /^CB/ }).click();
    await page.getByTestId('fixed-price-switch').click();

    const manualPriceInput = page.getByTestId('manual-price-vnd-input');
    await manualPriceInput.fill('950000');
    await page.getByRole('button', { name: '10%' }).click();

    await expect(page.getByTestId('summary-total-vnd')).toHaveText('2.565.000 ₫');
    await expect(page.getByTestId('quote-nights-table')).toContainText('950.000 ₫');

    await page.screenshot({
      path: path.join(screenshotOutDir, 'individual-pricing-desktop.png'),
      fullPage: true,
    });

    // 5. Tablet viewport check & screenshot
    await page.setViewportSize({ width: 1024, height: 768 });
    const tabletOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(tabletOverflow).toBe(false);
    await page.screenshot({
      path: path.join(screenshotOutDir, 'individual-tablet.png'),
      fullPage: true,
    });

    // 6. Confirm flag & submit -> redirects to /frontdesk with toast and new booking on board
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByTestId('flag-confirmed').click();
    await page.getByTestId('submit-individual-reservation').click();

    await expect(page).toHaveURL(/\/frontdesk$/);
    await expect(
      page.getByText('Tạo đặt phòng W032200 thành công', { exact: true }),
    ).toBeVisible();
    await expect(page.getByTestId('board-row-201')).toContainText('Nguyễn Văn An');

    expect(unexpectedConsoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
