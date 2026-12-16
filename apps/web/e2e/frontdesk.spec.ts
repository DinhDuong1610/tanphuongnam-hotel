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
  const navStart = Date.now();
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(page).toHaveURL(/\/frontdesk$/);
  await expect(page.getByTestId('board-grid')).toBeVisible();
  const initialPaintMs = Date.now() - navStart;
  console.log(`[FE-03 e2e] Initial /frontdesk board paint after login: ${initialPaintMs}ms`);
}

test.describe('Frontdesk Gantt Board (MSW enabled)', () => {
  test('renders 44 rooms, legend counters, tooltip, action bar, range/sort switches, drag-select, and captures screenshots', async ({
    page,
  }) => {
    const { unexpectedConsoleErrors, pageErrors } = trackErrors(page);
    fs.mkdirSync(screenshotOutDir, { recursive: true });

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAsMinh(page);

    // 1. Verify 40 visible rooms (801, 802, 9000, 9001 hidden), 14 day headers, and zero horizontal page overflow at 1440 & 1366
    const grid = page.getByTestId('board-grid');
    await expect(grid.locator('[role="row"]')).toHaveCount(41);

    for (const width of [1440, 1366]) {
      await page.setViewportSize({ width, height: 900 });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflow).toBe(false);
    }
    await page.setViewportSize({ width: 1440, height: 900 });

    // 2. Verify all 12 legend items have numeric counters
    const legend = page.getByTestId('board-legend');
    const expectedLegendCounts: Record<string, number> = {
      CONFIRMED: 1,
      TENTATIVE: 1,
      DEPOSITED: 3,
      EXP_ARRIVAL: 1,
      NO_SHOW: 1,
      FOC: 1,
      IN_HOUSE: 2,
      EXP_DEPARTURE: 1,
      CHECKED_OUT: 1,
      LATE_CHECKED_OUT: 1,
      LOCK: 1,
      EMPTY: 26,
    };
    for (const [status, expectedCount] of Object.entries(expectedLegendCounts)) {
      const badge = legend.locator(`[data-status="${status}"]`);
      await expect(badge).toBeVisible();
      await expect(badge).toContainText(String(expectedCount));
    }

    await page.screenshot({
      path: path.join(screenshotOutDir, 'frontdesk-desktop.png'),
      fullPage: true,
    });

    // 3. Hover segment -> tooltip shows booking details
    const confirmedSeg = page.getByTestId('board-segment-00000000-0101-4000-8000-000000000005');
    await confirmedSeg.hover();
    const tooltip = page.getByTestId('segment-tooltip-00000000-0101-4000-8000-000000000005');
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toContainText('W032104');
    await expect(tooltip).toContainText('Phạm Quốc Bảo');
    await expect(tooltip).toContainText('TVK-55102');

    // 4. Select segment -> action bar visible, Edit booking navigates to /reservations/[id], Esc clears
    const visibleSeg = page.getByTestId('board-segment-00000000-0101-4000-8000-000000000009');
    await visibleSeg.click();
    const actionBar = page.getByTestId('board-action-bar');
    await expect(actionBar).toBeVisible();
    await expect(actionBar).toContainText('W032112');
    await expect(actionBar.getByTestId('action-cancelRoom')).toBeDisabled();

    await page.screenshot({
      path: path.join(screenshotOutDir, 'frontdesk-selected-desktop.png'),
      fullPage: true,
    });

    await actionBar.getByTestId('action-edit-booking').click();
    await expect(page).toHaveURL(/\/reservations\/00000000-0201-4000-8000-000000000009$/);
    await page.getByRole('link', { name: 'Về sơ đồ Tiền sảnh' }).click();
    await expect(page).toHaveURL(/\/frontdesk$/);
    await expect(page.getByTestId('board-grid')).toBeVisible();

    await visibleSeg.click();
    await expect(page.getByTestId('board-action-bar')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('board-action-bar')).toBeHidden();

    // 5. Switch range to 3 weeks (21) and Month (31) and verify month view paints fast (< 1.5s)
    await page.getByTestId('range-21').click();
    await expect(grid.locator('[role="row"]').first().locator('[role="columnheader"]')).toHaveCount(
      4 + 21,
    );

    const monthStart = Date.now();
    await page.getByTestId('range-31').click();
    await expect(grid.locator('[role="row"]').first().locator('[role="columnheader"]')).toHaveCount(
      4 + 31,
    );
    const monthRenderMs = Date.now() - monthStart;
    console.log(`[FE-03 e2e] Month view (44 x 31) switch render: ${monthRenderMs}ms`);
    expect(monthRenderMs).toBeLessThan(1500);

    await page.screenshot({
      path: path.join(screenshotOutDir, 'frontdesk-month-desktop.png'),
      fullPage: true,
    });

    // Switch back to 14 days for tablet & drag-select tests
    await page.getByTestId('range-14').click();
    await expect(grid.locator('[role="row"]').first().locator('[role="columnheader"]')).toHaveCount(
      4 + 14,
    );

    // 6. Sort switch: by room number then back by class
    await page.getByTestId('sort-number').click();
    await expect(grid.locator('[data-room-number]').nth(1)).toHaveAttribute('data-room-number', '202');

    await page.getByTestId('sort-class').click();
    await expect(grid.locator('[data-room-number]').nth(1)).toHaveAttribute('data-room-number', '301');

    // 7. Tablet screenshot (1024 x 768)
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.screenshot({
      path: path.join(screenshotOutDir, 'frontdesk-tablet.png'),
      fullPage: true,
    });

    // 8. Unassigned drawer check
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByTestId('unassigned-trigger').click();
    await expect(page.getByTestId('unassigned-drawer-body')).toBeVisible();
    await expect(page.getByTestId('unassigned-item-W032198')).toBeVisible();
    await page.keyboard.press('Escape');

    // 9. Drag-select 3 empty cells on room 201 -> opens /reservations/new with roomId & from/to
    const row201Cells = page
      .getByTestId('board-row-201')
      .locator('[data-occupied="false"]');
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

    expect(unexpectedConsoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
