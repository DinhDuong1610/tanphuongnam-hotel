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
      // Chromium logs 401 responses from /auth/me (unauthenticated check) and invalid login attempts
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

test.describe('App shell, auth gate, i18n, and PWA (MSW enabled)', () => {
  test('deep link redirects to login and back, shell navigation & language switch work, and captures responsive screenshots', async ({
    page,
  }) => {
    const { unexpectedConsoleErrors, pageErrors } = trackErrors(page);
    fs.mkdirSync(screenshotOutDir, { recursive: true });

    // 1. Deep link while unauthenticated -> redirected to /login?next=%2Frates
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/rates', { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(/\/login\?next=%2Frates/);
    await expect(page.getByRole('heading', { name: 'Tân Phương Nam Hotel' })).toBeVisible();

    // Capture desktop login screenshot
    await page.screenshot({
      path: path.join(screenshotOutDir, 'login-desktop.png'),
      fullPage: true,
    });

    // Capture tablet & phone login screenshots
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.screenshot({
      path: path.join(screenshotOutDir, 'login-tablet.png'),
      fullPage: true,
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({
      path: path.join(screenshotOutDir, 'login-phone.png'),
      fullPage: true,
    });

    // 2. Wrong password shows 401 error banner
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByLabel(/Tên đăng nhập/).fill('minh');
    await page.getByLabel(/Mật khẩu/).fill('WrongPass@999');
    await page.getByRole('button', { name: 'Đăng nhập' }).click();
    await expect(page.getByTestId('login-error')).toContainText(
      'Tên đăng nhập hoặc mật khẩu không đúng.',
    );

    // 3. Successful login redirects back to deep-linked /rates
    await page.getByLabel(/Mật khẩu/).fill('ChangeMe@123');
    await page.getByLabel(/Mật khẩu/).press('Enter');
    await expect(page).toHaveURL(/\/rates$/);
    await expect(page.getByRole('heading', { name: 'Giá phòng (9 hạng phòng)' })).toBeVisible();
    await expect(page.getByText('9 hạng phòng · Áp dụng cho đặt phòng mới')).toBeVisible();
    await expect(page.getByText('1.090.000 ₫').first()).toBeVisible();
    await expect(page.getByText('TWJUI').first()).toBeVisible();

    // 4. Desktop menu navigation across legacy groups
    await page.getByRole('button', { name: 'Quản lý khách sạn' }).click();
    await page.getByRole('menuitem', { name: 'Tiền sảnh' }).click();
    await expect(page).toHaveURL(/\/frontdesk$/);
    await expect(page.getByRole('heading', { name: 'Tiền sảnh' })).toHaveCount(0);
    await expect(page.getByTestId('board-grid')).toBeVisible();

    // Capture desktop shell screenshot on /frontdesk
    await page.screenshot({
      path: path.join(screenshotOutDir, 'shell-desktop.png'),
      fullPage: true,
    });

    // Navigate via Quản lý thanh toán -> Đặt cọc
    await page.getByRole('button', { name: 'Quản lý thanh toán' }).click();
    await page.getByRole('menuitem', { name: 'Đặt cọc' }).click();
    await expect(page).toHaveURL(/\/deposits$/);
    await expect(page.getByRole('heading', { name: 'Đặt cọc' })).toBeVisible();
    await expect(page.getByTestId('deposits-collect-btn')).toBeVisible();

    // Navigate direct link Báo cáo
    await page.getByRole('link', { name: 'Báo cáo' }).click();
    await expect(page).toHaveURL(/\/reports$/);
    await expect(page.getByRole('heading', { name: /Báo cáo/ })).toBeVisible();

    // 5. Language switch vi -> en -> vi
    await page.getByRole('button', { name: 'Chuyển sang tiếng Anh' }).click();
    await expect(page.getByRole('link', { name: 'Reports' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Front Desk & Cashier Reports' })).toBeVisible();

    await page.getByRole('button', { name: 'Switch to Vietnamese' }).click();
    await expect(page.getByRole('link', { name: 'Báo cáo' })).toBeVisible();

    // 6. Tablet & phone responsive drawer screenshots on /frontdesk
    await page.getByRole('button', { name: 'Quản lý khách sạn' }).click();
    await page.getByRole('menuitem', { name: 'Tiền sảnh' }).click();
    await expect(page).toHaveURL(/\/frontdesk$/);

    await page.setViewportSize({ width: 1024, height: 768 });
    await page.screenshot({
      path: path.join(screenshotOutDir, 'shell-tablet.png'),
      fullPage: true,
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({
      path: path.join(screenshotOutDir, 'shell-phone.png'),
      fullPage: true,
    });

    // Open mobile/tablet drawer and navigate to Buồng phòng
    await page.getByTestId('mobile-menu-trigger').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('dialog').getByRole('link', { name: 'Buồng phòng' }).click();
    await expect(page).toHaveURL(/\/housekeeping$/);
    await expect(page.getByRole('heading', { name: 'Buồng phòng' })).toBeVisible();

    // 7. Logout clears session and protects /frontdesk again
    await page.getByTestId('user-menu-trigger').click();
    await page.getByRole('menuitem', { name: 'Đăng xuất' }).click();
    await expect(page).toHaveURL(/\/login$/);

    await page.goto('/frontdesk', { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(/\/login\?next=%2Ffrontdesk/);

    expect(unexpectedConsoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('login with huyen (mustChangePassword) forces password change before frontdesk', async ({
    page,
  }) => {
    const { unexpectedConsoleErrors, pageErrors } = trackErrors(page);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/login', { waitUntil: 'networkidle' });

    await page.getByLabel(/Tên đăng nhập/).fill('huyen');
    await page.getByLabel(/Mật khẩu/).fill('ChangeMe@123');
    await page.getByRole('button', { name: 'Đăng nhập' }).click();

    await expect(page).toHaveURL(/\/account\/change-password/);
    await expect(page.getByTestId('forced-password-banner')).toBeVisible();

    // Attempting to bypass by visiting /frontdesk directly bounces back to /account/change-password
    await page.goto('/frontdesk', { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(/\/account\/change-password/);

    // Complete password change
    await page.getByLabel(/Mật khẩu hiện tại/).fill('ChangeMe@123');
    await page.getByLabel(/^Mật khẩu mới/).fill('NewHotel@2026');
    await page.getByLabel(/Xác nhận mật khẩu mới/).fill('NewHotel@2026');
    await page.getByRole('button', { name: 'Lưu mật khẩu mới' }).click();

    await expect(page).toHaveURL(/\/frontdesk$/);
    await expect(page.getByRole('heading', { name: 'Tiền sảnh' })).toHaveCount(0);
    await expect(page.getByTestId('board-grid')).toBeVisible();

    expect(unexpectedConsoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('exposes installable PWA web app manifest', async ({ request }) => {
    const response = await request.get('/manifest.webmanifest');
    expect(response.status()).toBe(200);
    const manifest = (await response.json()) as {
      name: string;
      short_name: string;
      start_url: string;
      theme_color: string;
      display: string;
      icons: Array<{ src: string; sizes: string; type: string; purpose?: string }>;
    };

    expect(manifest.name).toBe('Tân Phương Nam Hotel');
    expect(manifest.short_name).toBe('TPN Lễ tân');
    expect(manifest.start_url).toBe('/frontdesk');
    expect(manifest.theme_color).toBe('#c84b18');
    expect(manifest.display).toBe('standalone');
    expect(manifest.icons.some((icon) => icon.sizes === '192x192' && icon.purpose === 'any')).toBe(true);
    expect(manifest.icons.some((icon) => icon.sizes === '512x512' && icon.purpose === 'any')).toBe(true);
    expect(manifest.icons.some((icon) => icon.sizes === '192x192' && icon.purpose === 'maskable')).toBe(true);
    expect(manifest.icons.some((icon) => icon.sizes === '512x512' && icon.purpose === 'maskable')).toBe(true);

    for (const icon of manifest.icons) {
      const iconRes = await request.get(icon.src);
      expect(iconRes.status()).toBe(200);
    }
    const swRes = await request.get('/sw.js');
    expect(swRes.status()).toBe(200);
  });
});
