import fs from 'node:fs';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const mainRepoOutbox = path.resolve(process.cwd(), '../../.agents/outbox/FE-15');
const fallbackMainRepoOutbox = path.resolve(
  process.cwd(),
  '../../../../tanphuongnam/.agents/outbox/FE-15',
);
const screenshotDir = process.env.SCREENSHOT_OUT_DIR
  ? path.resolve(process.env.SCREENSHOT_OUT_DIR)
  : fs.existsSync(path.resolve(process.cwd(), '../../../../tanphuongnam/.agents'))
    ? fallbackMainRepoOutbox
    : fs.existsSync(path.resolve(process.cwd(), '../../.agents'))
      ? mainRepoOutbox
      : path.resolve(process.cwd(), 'test-results', 'fe15-screenshots');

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
  const submitBtn = page.getByRole('button', { name: 'Đăng nhập' });
  await expect(submitBtn).toBeEnabled({ timeout: 30_000 });
  await submitBtn.click();
  await expect(page).toHaveURL(/\/frontdesk$/, { timeout: 30_000 });
  await expect(page.getByTestId('board-grid')).toBeVisible({ timeout: 30_000 });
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

test.describe('FE-15 Data Sync (KBTT + One Hotel with mocked bridge + MSW)', () => {
  test.setTimeout(90_000);

  test('manual sync runs KBTT then One Hotel, displays OH card, skip reasons, and priority note', async ({
    page,
  }) => {
    fs.mkdirSync(screenshotDir, { recursive: true });
    const { unexpectedConsoleErrors, pageErrors } = trackErrors(page);

    await page.addInitScript(() => {
      const requests: Array<Record<string, unknown>> = [];
      (window as unknown as { __syncRequests?: Array<Record<string, unknown>> }).__syncRequests =
        requests;

      const addDays = (iso: string, days: number) => {
        const d = new Date(`${iso}T00:00:00Z`);
        d.setUTCDate(d.getUTCDate() + days);
        return d.toISOString().slice(0, 10);
      };

      window.postMessage({ source: 'tpn-kbtt-ext', type: 'READY', version: '1.1.0' }, '*');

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
              version: '1.1.0',
              loggedIn: true,
            },
            '*',
          );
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

        if (msg.type === 'OPEN_LOGIN' || msg.type === 'OH_OPEN_LOGIN') {
          window.postMessage({ source: 'tpn-kbtt-ext', id: msg.id, ok: true }, '*');
          return;
        }

        if (msg.type === 'FETCH') {
          setTimeout(() => {
            if (msg.kind === 'VN' && msg.endpoint === 'current' && msg.page === 0) {
              window.postMessage(
                {
                  source: 'tpn-kbtt-ext',
                  id: msg.id,
                  ok: true,
                  content: [
                    {
                      id: 'VN-FE15-1001',
                      hoTen: 'Ngô Minh Châu',
                      quocTich: 'VNM',
                      gioiTinh: 'F',
                      ngayThangNamSinh: '1993-05-11',
                      loaiGiayTo: 1,
                      soGiayTo: '048193001122',
                      soPhong: '201',
                      ngayDenCslt: '2026-12-16T14:00:00+07:00',
                      ngayDiDuKien: '2026-12-19T12:00:00+07:00',
                      ngayDiCslt: null,
                      regDate: '2026-12-16T14:10:00+07:00',
                      tenNguoiNhap: 'Minh',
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
          }, 80);
          return;
        }

        if (msg.type === 'OH_FETCH') {
          const syncFrom = String(msg.dateFrom);
          const futureFrom = addDays(syncFrom, 30);
          const futureTo = addDays(syncFrom, 32);
          setTimeout(() => {
            window.postMessage(
              {
                source: 'tpn-kbtt-ext',
                id: msg.id,
                ok: true,
                bookings: [
                  {
                    reservationId: 'oh-e2e-1',
                    code: 'W091501',
                    groupCode: null,
                    createdDate: syncFrom,
                    createdBy: 'Minh',
                    company: null,
                    guestName: 'Lê Hoàng Long',
                    bookerName: null,
                    arrivalDate: futureFrom,
                    departureDate: futureTo,
                    roomCount: 1,
                    nights: 2,
                    rate: 1_090_000,
                    amount: 2_180_000,
                    status: 'Đã xếp phòng',
                    hasDeposit: false,
                    currency: 'VND',
                    roomClassName: 'TWJUI',
                    note: 'Khách đặt qua One Hotel',
                    assignments: [
                      {
                        cellId: 'c-oh-1',
                        roomNumber: '204',
                        from: futureFrom,
                        nights: 2,
                        statusClass: 'bg-green',
                        resStatus: 'Đã xếp phòng',
                      },
                    ],
                  },
                  {
                    // Conflicts with KBTT seed declaration in room 202
                    reservationId: 'oh-e2e-2',
                    code: 'W091502',
                    groupCode: null,
                    createdDate: syncFrom,
                    createdBy: 'Minh',
                    company: null,
                    guestName: 'Khách Trùng KBTT',
                    bookerName: null,
                    arrivalDate: syncFrom,
                    departureDate: addDays(syncFrom, 2),
                    roomCount: 1,
                    nights: 2,
                    rate: 1_090_000,
                    amount: 2_180_000,
                    status: 'Đã xếp phòng',
                    hasDeposit: false,
                    currency: 'VND',
                    roomClassName: 'TWJUI',
                    note: null,
                    assignments: [
                      {
                        cellId: 'c-oh-2',
                        roomNumber: '202',
                        from: syncFrom,
                        nights: 2,
                        statusClass: 'bg-green',
                        resStatus: 'Đã xếp phòng',
                      },
                    ],
                  },
                  {
                    // No assignment -> NO_ASSIGNMENT
                    reservationId: 'oh-e2e-3',
                    code: 'W091503',
                    groupCode: null,
                    createdDate: syncFrom,
                    createdBy: 'Minh',
                    company: null,
                    guestName: 'Khách Chưa Gán Phòng',
                    bookerName: null,
                    arrivalDate: futureFrom,
                    departureDate: futureTo,
                    roomCount: 1,
                    nights: 2,
                    rate: 1_090_000,
                    amount: 2_180_000,
                    status: 'Chưa xếp phòng',
                    hasDeposit: false,
                    currency: 'VND',
                    roomClassName: 'TWJUI',
                    note: null,
                    assignments: [],
                  },
                ],
              },
              '*',
            );
          }, 180);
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
    await expect(page.getByTestId('onehotel-priority-note')).toContainText(
      'Từ hôm nay trở đi lấy từ One Hotel; trùng phòng thì ưu tiên dữ liệu khai báo lưu trú.',
    );

    // Wait for initial auto-sync to complete cleanly
    await expect(page.getByTestId('portal-sync-now-btn')).toBeEnabled();
    await expect(page.getByTestId('oh-status-logged-in')).toContainText('Đã đăng nhập');
    await expect(page.getByTestId('oh-last-run-stats')).toContainText(
      'Tạo mới: 1 · Cập nhật: 0 · Hủy: 2 · Bỏ qua: 2',
    );

    // Trigger manual sync and observe both KBTT and One Hotel progress / execution order
    await page.getByTestId('portal-sync-now-btn').click();
    await expect(page.getByTestId('portal-sync-progress-card')).toBeVisible();
    await expect(page.getByText('Đồng bộ dữ liệu thành công', { exact: true })).toBeVisible();
    await expect(page.getByTestId('portal-sync-progress-card')).toBeHidden();

    // Close toast before taking clean screenshots
    const closeToast = page.getByRole('button', { name: 'Đóng thông báo' }).first();
    if (await closeToast.isVisible()) {
      await closeToast.click();
    }

    // Check skip reasons summary (PII-free) and updated stats (second run updates oh-e2e-1)
    const skipSummary = page.getByTestId('oh-skip-reasons-summary');
    await expect(skipSummary).toBeVisible();
    await expect(skipSummary).toContainText('Trùng phòng KBTT: 1');
    await expect(skipSummary).toContainText('Chưa xếp phòng: 1');
    await expect(skipSummary).not.toContainText('W091502');
    await expect(page.getByTestId('oh-last-run-stats')).toContainText(
      'Tạo mới: 0 · Cập nhật: 1 · Hủy: 0 · Bỏ qua: 2',
    );

    // Verify KBTT ran before OH_FETCH and OH_FETCH used [syncFrom, syncFrom + 2 years]
    const reqTypes = await page.evaluate(() => {
      const list =
        (window as unknown as { __syncRequests?: Array<Record<string, unknown>> }).__syncRequests ??
        [];
      return list.map((r) => ({ type: r.type, dateFrom: r.dateFrom, dateTo: r.dateTo }));
    });
    const lastFetchIdx = reqTypes.map((r) => r.type).lastIndexOf('FETCH');
    const lastOhFetchIdx = reqTypes.map((r) => r.type).lastIndexOf('OH_FETCH');
    expect(lastFetchIdx).toBeGreaterThan(-1);
    expect(lastOhFetchIdx).toBeGreaterThan(lastFetchIdx);
    const ohFetchReq = reqTypes[lastOhFetchIdx]!;
    expect(String(ohFetchReq.dateTo).slice(0, 4)).toBe(
      String(Number(String(ohFetchReq.dateFrom).slice(0, 4)) + 2),
    );

    await assertNoSevereAxeIssues(page, 'data-sync-desktop');
    await assertResponsiveLayout(page, 1440, 900, false);
    await page.screenshot({
      path: path.join(screenshotDir, '01-data-sync-desktop.png'),
      fullPage: true,
    });

    await assertResponsiveLayout(page, 1024, 768, true);
    await page.screenshot({
      path: path.join(screenshotDir, '02-data-sync-tablet.png'),
      fullPage: false,
    });

    await assertResponsiveLayout(page, 390, 844, true);
    await page.screenshot({
      path: path.join(screenshotDir, '03-data-sync-phone.png'),
      fullPage: false,
    });

    expect(unexpectedConsoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('One Hotel NOT_LOGGED_IN isolates OH failure without failing KBTT and triggers OH_OPEN_LOGIN', async ({
    page,
  }) => {
    fs.mkdirSync(screenshotDir, { recursive: true });
    const { unexpectedConsoleErrors, pageErrors } = trackErrors(page);

    await page.addInitScript(() => {
      const requests: Array<Record<string, unknown>> = [];
      (window as unknown as { __syncRequests?: Array<Record<string, unknown>> }).__syncRequests =
        requests;

      window.postMessage({ source: 'tpn-kbtt-ext', type: 'READY', version: '1.1.0' }, '*');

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
              version: '1.1.0',
              loggedIn: true,
            },
            '*',
          );
          return;
        }

        if (msg.type === 'OH_PING') {
          window.postMessage(
            {
              source: 'tpn-kbtt-ext',
              id: msg.id,
              ok: true,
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

        if (msg.type === 'FETCH') {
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
          return;
        }

        if (msg.type === 'OH_FETCH') {
          window.postMessage(
            {
              source: 'tpn-kbtt-ext',
              id: msg.id,
              ok: false,
              error: 'NOT_LOGGED_IN',
              message: 'Hãy đăng nhập One Hotel',
            },
            '*',
          );
        }
      });
    });

    await loginAsMinh(page);

    // Header indicator shows error from One Hotel NOT_LOGGED_IN
    const indicator = page.getByTestId('portal-sync-header-indicator');
    await expect(indicator).toHaveAttribute('data-sync-state', 'error');
    await expect(page.getByText('Cần đăng nhập One Hotel', { exact: true })).toBeVisible();

    await indicator.click();
    await expect(page).toHaveURL(/\/residence\/portal-sync$/);

    // KBTT succeeded while One Hotel failed with NOT_LOGGED_IN
    await expect(page.getByTestId('portal-status-logged-in')).toContainText('Đã đăng nhập');
    await expect(page.getByTestId('last-run-status-badge')).toContainText('Thành công');
    await expect(page.getByTestId('oh-status-not-logged-in')).toContainText('Chưa đăng nhập');
    await expect(page.getByTestId('oh-last-run-status-badge')).toContainText('Thất bại');
    await expect(page.getByTestId('portal-sync-error-banner')).toHaveCount(0);

    const ohBanner = page.getByTestId('onehotel-sync-error-banner');
    await expect(ohBanner).toBeVisible();
    await expect(ohBanner).toContainText('Chưa đăng nhập One Hotel');

    const closeToast = page.getByRole('button', { name: 'Đóng thông báo' }).first();
    if (await closeToast.isVisible()) {
      await closeToast.click();
    }
    await assertNoSevereAxeIssues(page, 'data-sync-oh-not-logged-in');
    await page.screenshot({
      path: path.join(screenshotDir, '04-onehotel-not-logged-in.png'),
      fullPage: true,
    });

    await page.getByTestId('oh-error-open-login-btn').click();
    await expect
      .poll(() =>
        page.evaluate(() => {
          const list =
            (window as unknown as { __syncRequests?: Array<Record<string, unknown>> })
              .__syncRequests ?? [];
          return list.some((r) => r.type === 'OH_OPEN_LOGIN');
        }),
      )
      .toBe(true);

    expect(unexpectedConsoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
