import fs from 'node:fs';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const mainRepoOutbox = path.resolve(process.cwd(), '../../../../tanphuongnam/.agents/outbox/FE-12');
const screenshotDir = process.env.FE12_OUTBOX_DIR
  ? path.resolve(process.env.FE12_OUTBOX_DIR)
  : fs.existsSync(path.resolve(process.cwd(), '../../../../tanphuongnam/.agents'))
    ? mainRepoOutbox
    : path.resolve(process.cwd(), 'test-results', 'fe12-screenshots');

const VIEWPORTS = [
  { name: 'desktop-1440', width: 1440, height: 900, touchRequired: false },
  { name: 'tablet-land-1024', width: 1024, height: 768, touchRequired: true },
  { name: 'tablet-port-768', width: 768, height: 1024, touchRequired: true },
  { name: 'phone-390', width: 390, height: 844, touchRequired: true },
] as const;

const RES_W032104 = '00000000-0201-4000-8000-000000000005';
const RES_W032109 = '00000000-0201-4000-8000-000000000010';

async function checkAxe(page: Page, label: string, issues: string[]) {
  const results = await new AxeBuilder({ page }).analyze();
  const severe = results.violations.filter(
    (v) => v.impact === 'serious' || v.impact === 'critical',
  );
  for (const v of severe) {
    const sampleTargets = v.nodes
      .slice(0, 3)
      .map((n) => `${n.target.join(' ')} (${n.failureSummary?.replace(/\s+/g, ' ').slice(0, 120) ?? ''})`)
      .join(' | ');
    issues.push(
      `[AXE ${v.impact?.toUpperCase()}] ${label}: ${v.id} (${v.help}) — ${v.nodes.length} node(s): ${sampleTargets}`,
    );
  }
}

async function checkViewportLayout(
  page: Page,
  routeLabel: string,
  vp: (typeof VIEWPORTS)[number],
  issues: string[],
) {
  await page.setViewportSize({ width: vp.width, height: vp.height });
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
        '[role="tab"]',
        '[role="checkbox"]',
        '[role="switch"]',
      ].join(',');

      const els = Array.from(document.querySelectorAll<HTMLElement>(selector));
      for (const el of els) {
        if (el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true') {
          continue;
        }
        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
          continue;
        }
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        // Skip off-screen elements clipped inside collapsed containers
        if (rect.bottom < 0 || rect.top > window.innerHeight * 4) continue;
        if (el.getAttribute('data-testid')?.startsWith('board-cell-')) continue;
        if (el.closest('nav[aria-label="Breadcrumb"]')) continue;

        const role = el.getAttribute('role');
        const effectiveRect =
          role === 'checkbox' || role === 'switch'
            ? (el.closest('label, [data-touch-wrapper]')?.getBoundingClientRect() ?? rect)
            : rect;

        const w = Math.round(effectiveRect.width * 10) / 10;
        const h = Math.round(effectiveRect.height * 10) / 10;
        if (w < 43.5 || h < 43.5) {
          const id =
            el.getAttribute('data-testid') ||
            el.getAttribute('aria-label') ||
            el.textContent?.trim().slice(0, 24) ||
            el.tagName.toLowerCase();
          smallTargets.push(`${el.tagName.toLowerCase()}[${id}](${w}x${h})`);
        }
      }
    }

    const clippedDialogs: string[] = [];
    for (const dlg of Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"]'))) {
      const style = window.getComputedStyle(dlg);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const r = dlg.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (
        r.left < -1 ||
        r.top < -1 ||
        r.right > window.innerWidth + 1 ||
        r.bottom > window.innerHeight + 1
      ) {
        clippedDialogs.push(
          `dialog(${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)}x${Math.round(r.bottom)})`,
        );
      }
    }

    return {
      overflowX,
      scrollWidth: doc.scrollWidth,
      innerWidth: window.innerWidth,
      smallTargets: smallTargets.slice(0, 8),
      smallTargetCount: smallTargets.length,
      clippedDialogs,
    };
  }, vp.touchRequired);

  if (metrics.overflowX > 1) {
    issues.push(
      `[OVERFLOW] ${routeLabel} @ ${vp.name}: scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}`,
    );
  }
  if (metrics.clippedDialogs.length > 0) {
    issues.push(
      `[DIALOG CLIP] ${routeLabel} @ ${vp.name}: ${metrics.clippedDialogs.join(', ')}`,
    );
  }
  if (metrics.smallTargetCount > 0) {
    issues.push(
      `[TOUCH <44px] ${routeLabel} @ ${vp.name} (${metrics.smallTargetCount}): ${metrics.smallTargets.join(', ')}`,
    );
  }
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

test.describe('FE-12 Accessibility, Responsive & Screenshot Audit', () => {
  test.setTimeout(180_000);

  test('audits a11y (axe), responsive layouts, touch targets >=44px, and keyboard accessibility across all pages', async ({
    page,
  }) => {
    fs.mkdirSync(screenshotDir, { recursive: true });
    const issues: string[] = [];

    // 1. Login page
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/login', { waitUntil: 'networkidle' });
    await checkAxe(page, '/login', issues);
    for (const vp of VIEWPORTS) {
      await checkViewportLayout(page, '/login', vp, issues);
    }

    // 2. /dev/ui
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/dev/ui', { waitUntil: 'networkidle' });
    await checkAxe(page, '/dev/ui', issues);

    // Log in once
    await loginAsMinh(page);

    const routesToAudit: Array<{
      name: string;
      url: string;
      waitSelector: string;
      screenshotKey?: string;
    }> = [
      {
        name: 'frontdesk',
        url: '/frontdesk',
        waitSelector: '[data-testid="board-grid"]',
        screenshotKey: '01-frontdesk',
      },
      {
        name: 'reservations',
        url: '/reservations',
        waitSelector: 'main table, main h1',
        screenshotKey: '02-reservations',
      },
      {
        name: 'reservation-new-individual',
        url: '/reservations/new?kind=individual',
        waitSelector: 'form, main h1',
      },
      {
        name: 'reservation-detail',
        url: `/reservations/${RES_W032104}`,
        waitSelector: 'main h1',
        screenshotKey: '03-reservation-detail',
      },
      {
        name: 'availability',
        url: '/availability',
        waitSelector: 'main h1',
      },
      {
        name: 'check-in',
        url: '/check-in',
        waitSelector: 'main h1',
        screenshotKey: '04-check-in',
      },
      {
        name: 'check-out',
        url: '/check-out',
        waitSelector: 'main h1',
      },
      {
        name: 'housekeeping',
        url: '/housekeeping',
        waitSelector: 'main h1',
        screenshotKey: '05-housekeeping',
      },
      {
        name: 'deposits',
        url: '/deposits',
        waitSelector: '[data-testid="deposits-collect-btn"]',
        screenshotKey: '06-deposits',
      },
      {
        name: 'vouchers',
        url: '/vouchers',
        waitSelector: 'main h1',
      },
      {
        name: 'payment-folio',
        url: `/payments/${RES_W032109}`,
        waitSelector: '[data-testid="folio-room-card-0"]',
        screenshotKey: '07-payment-folio',
      },
      {
        name: 'reports-index',
        url: '/reports',
        waitSelector: '[data-testid="report-card-cashier"]',
        screenshotKey: '08-reports-index',
      },
      {
        name: 'reports-cashier',
        url: '/reports/cashier',
        waitSelector: '[data-testid="cashier-report-body"]',
        screenshotKey: '09-reports-cashier',
      },
      {
        name: 'reports-daily-revenue',
        url: '/reports/daily-revenue',
        waitSelector: '[data-testid="report-table-daily-revenue"]',
      },
      {
        name: 'reports-front-desk-room-revenue',
        url: '/reports/front-desk-room-revenue',
        waitSelector: '[data-testid="report-table-front-desk-room-revenue"]',
      },
      {
        name: 'rates',
        url: '/rates',
        waitSelector: 'main h1',
      },
      {
        name: 'room-classes',
        url: '/room-classes',
        waitSelector: 'main h1',
      },
      {
        name: 'invoices',
        url: '/invoices',
        waitSelector: 'main h1',
      },
      {
        name: 'residence',
        url: '/residence',
        waitSelector: 'main h1',
      },
      {
        name: 'account',
        url: '/account',
        waitSelector: 'main h1',
      },
    ];

    for (const route of routesToAudit) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(route.url, { waitUntil: 'networkidle' });
      await page.locator(route.waitSelector).first().waitFor({ state: 'visible' });

      await checkAxe(page, route.name, issues);

      for (const vp of VIEWPORTS) {
        await checkViewportLayout(page, route.name, vp, issues);
        if (route.screenshotKey) {
          await page.screenshot({
            path: path.join(screenshotDir, `${route.screenshotKey}-${vp.name}.png`),
            fullPage: false,
          });
        }
      }
    }

    // Verify M3 #6 cashier "Trạng thái" column completely visible inside 1440px viewport without clipping
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/reports/cashier', { waitUntil: 'networkidle' });
    await page.getByTestId('cashier-report-body').waitFor({ state: 'visible' });
    const paymentsTable = page.locator('[data-testid^="cashier-table-payments-"]').first();
    if ((await paymentsTable.count()) > 0) {
      const containerBox = await paymentsTable.boundingBox();
      const statusHeader = paymentsTable.locator('thead th').last();
      const statusBox = await statusHeader.boundingBox();
      if (containerBox && statusBox) {
        if (statusBox.x + statusBox.width > containerBox.x + containerBox.width + 1) {
          issues.push(
            `[M3 #6] Cashier payments "Trạng thái" header clipped at 1440px: headerRight=${Math.round(statusBox.x + statusBox.width)} > tableRight=${Math.round(containerBox.x + containerBox.width)}`,
          );
        }
      }
    }

    // Verify M3 #2 no raw WALKIN code in daily-revenue / front-desk-room-revenue
    for (const slug of ['daily-revenue', 'front-desk-room-revenue']) {
      await page.goto(`/reports/${slug}`, { waitUntil: 'networkidle' });
      const bodyText = await page.locator(`[data-testid="report-table-${slug}"]`).innerText();
      if (/\bWALKIN\b/.test(bodyText)) {
        issues.push(`[M3 #2] Raw WALKIN code still visible in /reports/${slug}`);
      }
    }

    // Check Frontdesk keyboard reachability, dialog focus trap, and mobile nav drawer usability
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto('/frontdesk', { waitUntil: 'networkidle' });
    await page.getByTestId('board-grid').waitFor({ state: 'visible' });

    await page.getByTestId('mobile-menu-trigger').click();
    const navDrawer = page.getByRole('dialog');
    await expect(navDrawer).toBeVisible();
    await checkAxe(page, 'mobile-nav-drawer', issues);
    await checkViewportLayout(page, 'mobile-nav-drawer', VIEWPORTS[2], issues);
    await page.keyboard.press('Escape');
    await expect(navDrawer).toBeHidden();

    // Keyboard select empty cell on Frontdesk -> Create Individual button reachable
    const emptyCell = page.locator('[data-testid^="board-cell-201-"][data-occupied="false"]').first();
    await emptyCell.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('board-action-bar')).toBeVisible();
    await expect(page.getByTestId('action-create-booking')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('board-action-bar')).toBeHidden();

    // Keyboard select segment on Frontdesk -> Move Room dialog focus trap + Esc
    const firstSeg = page.getByTestId(`board-segment-00000000-0101-4000-8000-000000000005`);
    await firstSeg.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('board-action-bar')).toBeVisible();
    await expect(page.getByTestId('action-checkIn')).toBeEnabled();
    await page.waitForTimeout(200);
    await checkAxe(page, 'frontdesk-action-bar', issues);

    await page.getByTestId('action-moveRoom').click();
    const moveDialog = page.getByRole('dialog');
    await expect(moveDialog).toBeVisible();
    // Verify focus moved inside dialog (focus trap)
    await expect.poll(() => page.evaluate(() => Boolean(document.activeElement?.closest('[role="dialog"]')))).toBe(true);
    await checkAxe(page, 'move-room-dialog', issues);
    await checkViewportLayout(page, 'move-room-dialog', VIEWPORTS[3], issues);
    await page.keyboard.press('Escape');
    await expect(moveDialog).toBeHidden();

    if (issues.length > 0) {
      console.log('=== AUDIT ISSUES FOUND ===\n' + issues.join('\n'));
    }
    expect(issues).toEqual([]);
  });
});
