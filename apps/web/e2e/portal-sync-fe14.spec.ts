import fs from 'node:fs';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const mainRepoOutbox = path.resolve(process.cwd(), '../../.agents/outbox/FE-14');
const fallbackMainRepoOutbox = path.resolve(
  process.cwd(),
  '../../../../tanphuongnam/.agents/outbox/FE-14',
);
const screenshotDir = process.env.SCREENSHOT_OUT_DIR
  ? path.resolve(process.env.SCREENSHOT_OUT_DIR)
  : fs.existsSync(path.resolve(process.cwd(), '../../../../tanphuongnam/.agents'))
    ? fallbackMainRepoOutbox
    : fs.existsSync(path.resolve(process.cwd(), '../../.agents'))
      ? mainRepoOutbox
      : path.resolve(process.cwd(), 'test-results', 'fe14-screenshots');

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
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login', { waitUntil: 'networkidle' });
  await page.getByLabel(/Tên đăng nhập/).fill('minh');
  await page.getByLabel(/Mật khẩu/).fill('ChangeMe@123');
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(page).toHaveURL(/\/frontdesk$/);
  await expect(page.getByTestId('board-grid')).toBeVisible();
}

async function assertResponsiveLayout(page: Page, width: number, height: number, checkTouch: boolean) {
  await page.setViewportSize({ width, height });
  await page.waitForTimeout(100);

  const metrics = await page.evaluate((touchRequired) => {
    const doc = document.documentElement;
    const overflowX = doc.scrollWidth - window.innerWidth;
    const smallTargets: string[] = [];

    if (touchRequired) {
      const selector = [
        'a[href]',
        'button',
        'input:not([type="hidden"])',
        'select',
        'textarea',
        '[role="button"]',
        '[role="combobox"]',
      ].join(',');

      for (const el of Array.from(document.querySelectorAll<HTMLElement>(selector))) {
        if (el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true') continue;
        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
          continue;
        }
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        if (el.closest('nav[aria-label="Breadcrumb"]')) continue;
        const w = Math.round(rect.width * 10) / 10;
        const h = Math.round(rect.height * 10) / 10;
        if (w < 43.5 || h < 43.5) {
          const id = el.getAttribute('data-testid') || el.getAttribute('aria-label') || el.tagName;
          smallTargets.push(`${id}(${w}x${h})`);
        }
      }
    }

    return { overflowX, smallTargets };
  }, checkTouch);

  expect(metrics.overflowX).toBeLessThanOrEqual(1);
  expect(metrics.smallTargets).toEqual([]);
}

async function assertNoSevereAxeIssues(page: Page, label: string) {
  const results = await new AxeBuilder({ page }).analyze();
  const severe = results.violations.filter(
    (v) => v.impact === 'serious' || v.impact === 'critical',
  );
  expect(severe, `Axe serious/critical violations on ${label}`).toEqual([]);
}

test.describe('FE-14 Portal Sync (mocked bridge + MSW)', () => {
  test.setTimeout(90_000);

  test('manual sync happy path, progress bar, filtering, reservation link, a11y and responsive screenshots', async ({
    page,
  }) => {
    fs.mkdirSync(screenshotDir, { recursive: true });
    const { unexpectedConsoleErrors, pageErrors } = trackErrors(page);

    await page.addInitScript(() => {
      const requests: Array<Record<string, unknown>> = [];
      (window as unknown as { __kbttRequests?: Array<Record<string, unknown>> }).__kbttRequests =
        requests;

      window.postMessage({ source: 'tpn-kbtt-ext', type: 'READY', version: '1.0.5' }, '*');

      window.addEventListener('message', (event) => {
        const msg = event.data as Record<string, unknown> | null;
        if (!msg || msg.source !== 'tpn-web') return;
        requests.push(msg);

        if (msg.type === 'PING') {
          window.postMessage(
            {
              source: 'tpn-kbtt-ext',
              id: msg.id,
              ok: true,
              version: '1.0.5',
              loggedIn: true,
            },
            '*',
          );
          return;
        }

        if (msg.type === 'OPEN_LOGIN' || msg.type === 'OH_OPEN_LOGIN') {
          window.postMessage({ source: 'tpn-kbtt-ext', id: msg.id, ok: true }, '*');
          return;
        }

        if (msg.type === 'OH_PING') {
          window.postMessage(
            {
              source: 'tpn-kbtt-ext',
              id: msg.id,
              ok: true,
              loggedIn: true,
            },
            '*',
          );
          return;
        }

        if (msg.type === 'OH_FETCH') {
          window.postMessage(
            {
              source: 'tpn-kbtt-ext',
              id: msg.id,
              ok: true,
              bookings: [],
            },
            '*',
          );
          return;
        }

        if (msg.type === 'FETCH') {
          const reply = () => {
            if (msg.kind === 'VN' && msg.endpoint === 'current' && msg.page === 0) {
              window.postMessage(
                {
                  source: 'tpn-kbtt-ext',
                  id: msg.id,
                  ok: true,
                  content: [
                    {
                      id: 'VN-E2E-1001',
                      hoTen: 'Hoàng Thị Lan',
                      quocTich: 'VNM',
                      gioiTinh: 'F',
                      ngayThangNamSinh: '1994-06-18',
                      loaiGiayTo: 1,
                      soGiayTo: '048194005566',
                      soPhong: '201',
                      ngayDenCslt: '2026-12-16T14:00:00+07:00',
                      ngayDiDuKien: '2026-12-19T12:00:00+07:00',
                      ngayDiCslt: null,
                      regDate: '2026-12-16T14:05:00+07:00',
                      tenNguoiNhap: 'Minh',
                    },
                  ],
                  totalElements: 1,
                },
                '*',
              );
              return;
            }
            if (msg.kind === 'FOREIGN' && msg.endpoint === 'current' && msg.page === 0) {
              window.postMessage(
                {
                  source: 'tpn-kbtt-ext',
                  id: msg.id,
                  ok: true,
                  content: [
                    {
                      id: 'NN-E2E-2001',
                      hoTen: 'David Kim',
                      quocTich: 'KOR',
                      gioiTinh: 'M',
                      ngayThangNamSinh: '1989-11-05',
                      soHoChieu: 'M55667788',
                      soPhong: '302',
                      ngayDenCslt: '2026-12-15T15:00:00+07:00',
                      ngayDiDuKien: '2026-12-17T12:00:00+07:00',
                      ngayDiCslt: '2026-12-17T10:30:00+07:00',
                      regDate: '2026-12-15T15:10:00+07:00',
                      tenNguoiNhap: 'Huyền',
                      trangThai: 'XN',
                    },
                  ],
                  totalElements: 1,
                },
                '*',
              );
              return;
            }
            window.postMessage(
              {
                source: 'tpn-kbtt-ext',
                id: msg.id,
                ok: true,
                content: [],
                totalElements: 0,
              },
              '*',
            );
          };

          const delayMs = msg.endpoint === 'current' && msg.kind === 'VN' ? 180 : 25;
          setTimeout(reply, delayMs);
        }
      });
    });

    await loginAsMinh(page);

    // Navigate via header sync icon (Khai báo lưu trú menu group is hidden)
    const nav = page.getByRole('navigation');
    await expect(nav.getByRole('button', { name: 'Khai báo lưu trú' })).toHaveCount(0);
    await page.getByTestId('portal-sync-header-indicator').click();
    await expect(page).toHaveURL(/\/residence\/portal-sync$/);

    await expect(page.getByRole('heading', { name: 'Đồng bộ dữ liệu' })).toBeVisible();
    await expect(page.getByTestId('ext-status-installed')).toContainText('Đã cài đặt (v1.0.5)');
    await expect(page.getByTestId('portal-status-logged-in')).toContainText('Đã đăng nhập');

    // Wait for initial auto-sync (if still running) before starting manual sync
    await expect(page.getByTestId('portal-sync-now-btn')).toBeEnabled();
    await expect(page.getByText('Hoàng Thị Lan')).toBeVisible();
    await expect(page.getByText('David Kim')).toBeVisible();

    // Run manual sync and verify progress card + completion toast
    await page.getByTestId('portal-sync-now-btn').click();
    await expect(page.getByTestId('portal-sync-progress-card')).toBeVisible();
    await expect(page.getByText('Đồng bộ dữ liệu thành công', { exact: true })).toBeVisible();
    await expect(page.getByTestId('portal-sync-progress-card')).toBeHidden();
    const closeToast1 = page.getByRole('button', { name: 'Đóng thông báo' }).first();
    if (await closeToast1.isVisible()) {
      await closeToast1.click();
    }

    // Verify dd/MM/yyyy dates and summary badge
    await expect(page.getByText('18/06/1994')).toBeVisible();
    await expect(page.getByTestId('portal-sync-counts-badge')).toBeVisible();

    await assertNoSevereAxeIssues(page, 'portal-sync-desktop');
    await assertResponsiveLayout(page, 1440, 900, false);
    await page.screenshot({
      path: path.join(screenshotDir, '01-portal-sync-desktop.png'),
      fullPage: true,
    });

    await assertResponsiveLayout(page, 1024, 768, true);
    await page.screenshot({
      path: path.join(screenshotDir, '02-portal-sync-tablet.png'),
      fullPage: false,
    });

    await assertResponsiveLayout(page, 768, 1024, true);

    await assertResponsiveLayout(page, 390, 844, true);
    await page.screenshot({
      path: path.join(screenshotDir, '03-portal-sync-phone.png'),
      fullPage: false,
    });

    // Restore desktop and test filtering + link to reservation
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByTestId('filter-query-input').fill('Hoàng Thị Lan');
    await page.getByTestId('filter-apply-btn').click();
    await expect(page.getByTestId('declarations-total-badge')).toContainText('1 lượt khai báo');
    await expect(page.getByText('David Kim')).toHaveCount(0);

    await page.getByTestId('filter-reset-btn').click();
    await expect(page.getByText('David Kim')).toBeVisible();

    // Click reservation code link -> opens reservation detail
    await page.getByTestId('declaration-res-link-VN-2026-0001').click();
    await expect(page).toHaveURL(/\/reservations\/00000000-0201-4000-8000-000000000002$/);

    expect(unexpectedConsoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('NOT_LOGGED_IN state shows header error indicator, banner, and triggers OPEN_LOGIN', async ({
    page,
  }) => {
    fs.mkdirSync(screenshotDir, { recursive: true });
    const { unexpectedConsoleErrors, pageErrors } = trackErrors(page);

    await page.addInitScript(() => {
      const requests: Array<Record<string, unknown>> = [];
      (window as unknown as { __kbttRequests?: Array<Record<string, unknown>> }).__kbttRequests =
        requests;

      window.postMessage({ source: 'tpn-kbtt-ext', type: 'READY', version: '1.0.5' }, '*');

      window.addEventListener('message', (event) => {
        const msg = event.data as Record<string, unknown> | null;
        if (!msg || msg.source !== 'tpn-web') return;
        requests.push(msg);

        if (msg.type === 'PING') {
          window.postMessage(
            {
              source: 'tpn-kbtt-ext',
              id: msg.id,
              ok: true,
              version: '1.0.5',
              loggedIn: false,
            },
            '*',
          );
          return;
        }

        if (msg.type === 'OPEN_LOGIN' || msg.type === 'OH_OPEN_LOGIN') {
          window.postMessage({ source: 'tpn-kbtt-ext', id: msg.id, ok: true }, '*');
          return;
        }

        if (msg.type === 'OH_PING') {
          window.postMessage(
            {
              source: 'tpn-kbtt-ext',
              id: msg.id,
              ok: true,
              loggedIn: true,
            },
            '*',
          );
          return;
        }

        if (msg.type === 'OH_FETCH') {
          window.postMessage(
            {
              source: 'tpn-kbtt-ext',
              id: msg.id,
              ok: true,
              bookings: [],
            },
            '*',
          );
          return;
        }

        if (msg.type === 'FETCH') {
          window.postMessage(
            {
              source: 'tpn-kbtt-ext',
              id: msg.id,
              ok: false,
              error: 'NOT_LOGGED_IN',
              message: 'Hãy đăng nhập cổng khai báo lưu trú',
            },
            '*',
          );
        }
      });
    });

    await loginAsMinh(page);

    // Auto-sync triggers NOT_LOGGED_IN toast & header error indicator
    const indicator = page.getByTestId('portal-sync-header-indicator');
    await expect(indicator).toHaveAttribute('data-sync-state', 'error');
    await expect(page.getByText('Cần đăng nhập cổng khai báo lưu trú', { exact: true })).toBeVisible();

    // Clicking indicator navigates to /residence/portal-sync
    await indicator.click();
    await expect(page).toHaveURL(/\/residence\/portal-sync$/);

    await expect(page.getByTestId('portal-status-not-logged-in')).toContainText('Chưa đăng nhập');
    const errorBanner = page.getByTestId('portal-sync-error-banner');
    await expect(errorBanner).toBeVisible();
    await expect(errorBanner).toContainText('Chưa đăng nhập cổng khai báo lưu trú');

    const closeToast2 = page.getByRole('button', { name: 'Đóng thông báo' }).first();
    if (await closeToast2.isVisible()) {
      await closeToast2.click();
    }
    await assertNoSevereAxeIssues(page, 'portal-sync-not-logged-in');
    await page.screenshot({
      path: path.join(screenshotDir, '04-portal-sync-not-logged-in.png'),
      fullPage: true,
    });

    // Click "Đăng nhập cổng" -> sends OPEN_LOGIN message
    await page.getByTestId('error-open-login-btn').click();
    await expect
      .poll(() =>
        page.evaluate(() => {
          const list =
            (window as unknown as { __kbttRequests?: Array<Record<string, unknown>> })
              .__kbttRequests ?? [];
          return list.some((r) => r.type === 'OPEN_LOGIN');
        }),
      )
      .toBe(true);

    expect(unexpectedConsoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('no extension state shows install hint and opens install guide dialog', async ({
    page,
  }) => {
    fs.mkdirSync(screenshotDir, { recursive: true });
    const { unexpectedConsoleErrors, pageErrors } = trackErrors(page);

    await loginAsMinh(page);
    await page.goto('/residence/portal-sync', { waitUntil: 'networkidle' });

    await expect(page.getByTestId('ext-status-missing')).toContainText('Chưa cài đặt');
    await expect(page.getByTestId('portal-sync-error-banner')).toHaveCount(0);

    await page.getByTestId('open-install-guide-btn').click();
    const dialog = page.getByTestId('extension-install-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('tools/kbtt-extension/README.md');

    await assertNoSevereAxeIssues(page, 'portal-sync-install-guide');
    await page.screenshot({
      path: path.join(screenshotDir, '05-portal-sync-no-extension-guide.png'),
      fullPage: true,
    });

    expect(unexpectedConsoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
