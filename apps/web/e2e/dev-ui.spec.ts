import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const screenshotOutDir =
  process.env.SCREENSHOT_OUT_DIR || path.resolve(process.cwd(), 'test-results', 'screenshots');

test.describe('/dev/ui style guide', () => {
  test('renders all design system components and captures desktop & tablet screenshots', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/dev/ui', { waitUntil: 'networkidle' });

    await expect(
      page.getByRole('heading', { name: 'Hệ thống thiết kế Tân Phương Nam Hotel' }),
    ).toBeVisible();

    // Verify all 11 BoardStatus + EMPTY badges render
    for (const status of [
      'CONFIRMED',
      'TENTATIVE',
      'DEPOSITED',
      'EXP_ARRIVAL',
      'NO_SHOW',
      'FOC',
      'IN_HOUSE',
      'EXP_DEPARTURE',
      'CHECKED_OUT',
      'LATE_CHECKED_OUT',
      'LOCK',
      'EMPTY',
    ]) {
      await expect(page.locator(`[data-status="${status}"]`).first()).toBeVisible();
    }

    // Verify MoneyInput formats VND integer cleanly
    const moneyInput = page.getByLabel(/Giá phòng mỗi đêm/);
    await expect(moneyInput).toHaveValue('1.090.000');

    // Verify DatePicker formats dd/MM/yyyy
    const dateInput = page.getByLabel(/Ngày đến/);
    await expect(dateInput).toHaveValue('13/12/2026');

    // Verify DataTable renders rows and sorts
    await expect(page.getByText('W032127')).toBeVisible();
    await expect(page.getByText('B000042')).toBeVisible();
    await page.getByRole('button', { name: 'Tiền phòng' }).click();
    await expect(
      page.getByRole('button', { name: 'Tiền phòng' }).locator('xpath=ancestor::th'),
    ).toHaveAttribute('aria-sort', 'ascending');

    // Capture desktop screenshot (1440x900)
    fs.mkdirSync(screenshotOutDir, { recursive: true });
    await page.screenshot({
      path: path.join(screenshotOutDir, 'ui-desktop.png'),
      fullPage: true,
    });

    // Verify Dialog opens and closes via Escape
    await page.getByRole('button', { name: 'Mở Dialog Check-in' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.screenshot({
      path: path.join(screenshotOutDir, 'ui-dialog.png'),
    });
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();

    // Switch to tablet viewport (1024x768) and verify layout
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(
      page.getByRole('heading', { name: 'Hệ thống thiết kế Tân Phương Nam Hotel' }),
    ).toBeVisible();
    await page.screenshot({
      path: path.join(screenshotOutDir, 'ui-tablet.png'),
      fullPage: true,
    });

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
