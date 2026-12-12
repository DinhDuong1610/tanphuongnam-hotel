// PM-02: Milestone M0 acceptance screenshots (real API + web, no mocks).
// Run: node tools/screenshots/m0.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE = process.env.WEB_URL ?? 'http://localhost:3000';
const API = process.env.API_URL ?? 'http://localhost:4000/api/v1';
const OUT = 'docs/reports/M0';
mkdirSync(OUT, { recursive: true });

const shots = [];
async function shot(page, name, opts = {}) {
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: opts.fullPage ?? false, ...opts });
  shots.push(name);
  console.log(`shot: ${name}`);
}

const api = await fetch(`${API}/health`).then((r) => r.json());
console.log('API health:', JSON.stringify(api));
if (api.db !== 'ok') throw new Error('API DB not ok');

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });

// 1. Login page
await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
await shot(page, '01-login');

// 2. Wrong password → error (result state)
await page.fill('#login-username', 'minh');
await page.fill('#login-password', 'WrongPass@1');
await page.click('button[type=submit]');
await page.waitForSelector('text=Tên đăng nhập hoặc mật khẩu không đúng', { timeout: 10000 }).catch(() => {});
await page.waitForTimeout(500);
await shot(page, '02-login-wrong-password');

// 3. Real login as huyen (mustChangePassword) → forced change screen
await page.fill('#login-password', 'ChangeMe@123');
await page.click('button[type=submit]');
await page.waitForURL('**/account/change-password**', { timeout: 15000 });
await page.waitForLoadState('networkidle');
await shot(page, '03-forced-change-password');

// 4. Change password (result)
await page.fill('#current-password', 'ChangeMe@123');
await page.fill('#new-password', 'NewPass@2026');
await page.fill('#confirm-password', 'NewPass@2026');
await page.click('button[type=submit]');
await page.waitForSelector('text=/thành công|Đổi mật khẩu/i', { timeout: 15000 }).catch(() => {});
await page.waitForTimeout(800);
await shot(page, '04-change-password-result');

// 5. Shell with real catalog data (after change password, user lands on frontdesk/shell)
await page.waitForURL((u) => !String(u).includes('change-password'), { timeout: 15000 }).catch(() => {});
await page.goto(`${BASE}/frontdesk`, { waitUntil: 'networkidle' });
await page.waitForTimeout(1000);
await shot(page, '05-shell-frontdesk');

// 6. Menu navigation (Quản lý đặt phòng group) — drawer/menu screenshot
await page.setViewportSize({ width: 1024, height: 768 });
await page.goto(`${BASE}/rates`, { waitUntil: 'networkidle' });
await page.waitForTimeout(800);
await shot(page, '06-rates-tablet');

// 7. Logout → login page again
await page.setViewportSize({ width: 1440, height: 900 });
await page.goto(`${BASE}/frontdesk`, { waitUntil: 'networkidle' });
await page.getByTestId('user-menu-trigger').click().catch(() => {});
await page.waitForTimeout(500);
const logout = page.getByRole('menuitem', { name: 'Đăng xuất' });
if (await logout.count()) await logout.click();
await page.waitForURL('**/login**', { timeout: 15000 }).catch(() => {});
await page.waitForTimeout(500);
await shot(page, '07-logout');

// 8. Deep-link redirect when logged out
await page.goto(`${BASE}/frontdesk`, { waitUntil: 'networkidle' });
await page.waitForTimeout(800);
await shot(page, '08-redirect-login');

await browser.close();
console.log('DONE. shots:', shots.join(', '));
console.log(errors.length ? `CONSOLE/PAGE ERRORS:\n${errors.join('\n')}` : 'No console errors.');
if (errors.length) process.exitCode = 2;
