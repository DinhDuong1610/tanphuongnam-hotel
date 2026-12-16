import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { mkdtemp, rm, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const profileRoot = resolve(fileURLToPath(new URL('../node_modules/', import.meta.url)));
const profile = await mkdtemp(`${profileRoot}/.smoke-profile-`);
const context = await chromium.launchPersistentContext(
  profile,
  { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`] },
);
try {
  const ohOrigin = process.env.TPN_ONEHOTEL_ORIGIN ?? 'http://gialinh.onehotelonline.com';
  let signedIn = false;
  await context.route(`${ohOrigin}/**`, route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/BookingHistory')) {
      const headers = ['RSV', 'Mã đoàn', 'Ngày tạo', 'Người tạo', 'Công ty', 'Tên khách', 'Người đặt', 'Ngày đến', 'Ngày đi', 'S.Phòng', 'S.Đêm', 'Giá phòng', 'Tiền phòng', 'Trạng thái', 'Đặt cọc?', 'Tiền tệ', 'Hạng phòng', 'Ghi chú'];
      return route.fulfill({ contentType: 'text/html', body: `<table id="tb"><thead><tr>${headers.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody></tbody></table>` });
    }
    return route.fulfill({ contentType: 'text/html', body: signedIn ? '<div id="_Lobby"></div>' : '<form>Login</form>' });
  });
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker', { timeout: 15_000 });
  const id = new URL(worker.url()).hostname;
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`chrome-extension://${id}/popup.html`);
  await page.waitForFunction(() => document.querySelector('#status').dataset.state === 'signed-out', undefined, { timeout: 10_000 });
  assert.match(await page.locator('#version').textContent(), /0\.1\.0/);
  assert.deepEqual(errors, []);
  const ping = await page.evaluate(() => chrome.runtime.sendMessage({ type: 'PING' }));
  assert.deepEqual(ping, { ok: true, version: '0.1.0', loggedIn: false });
  await page.waitForFunction(() => document.querySelector('#oh-status').dataset.state === 'signed-out');
  assert.deepEqual(await page.evaluate(() => chrome.runtime.sendMessage({ type: 'OH_PING' })), { ok: true, loggedIn: false });
  await page.locator('#oh-open').click();
  // The login action reuses the existing One Hotel tab.
  await page.waitForTimeout(100);
  signedIn = true;
  assert.deepEqual(await page.evaluate(() => chrome.runtime.sendMessage({ type: 'OH_PING' })), { ok: true, loggedIn: true });
  // Exercise the actual built content script and preserve the correlation envelope.
  const webOrigin = (process.env.TPN_WEB_ORIGINS ?? 'http://localhost:3000').split(',')[0].trim();
  await context.route(`${webOrigin}/**`, route => route.fulfill({ contentType: 'text/html', body: '<html><body>Smoke</body></html>' }));
  const web = await context.newPage();
  await web.goto(webOrigin);
  const fetched = await web.evaluate(() => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('OH bridge timeout')), 15_000);
    window.addEventListener('message', event => {
      if (event.data?.source === 'tpn-kbtt-ext' && event.data.id === 'oh-smoke') { clearTimeout(timer); resolve(event.data); }
    });
    window.postMessage({ source: 'tpn-web', id: 'oh-smoke', type: 'OH_FETCH', dateFrom: '2026-12-17', dateTo: '2027-12-17' }, location.origin);
  }));
  assert.deepEqual(fetched, { source: 'tpn-kbtt-ext', id: 'oh-smoke', ok: true, bookings: [] });
  assert.deepEqual(errors, []);
  // Capture the actual built popup with deterministic, synthetic runtime responses.
  // Only write outside the package when the caller explicitly supplies a destination.
  if (process.env.TPN_POPUP_SCREENSHOTS) {
    const directory = resolve(process.env.TPN_POPUP_SCREENSHOTS);
    await mkdir(directory, { recursive: true });
    for (const state of ['checking', 'signed-in', 'signed-out']) {
      const shot = await context.newPage();
      await shot.setViewportSize({ width: 340, height: 650 });
      await shot.addInitScript(state => {
        Object.defineProperty(navigator, 'language', { value: 'vi-VN' });
        chrome.runtime.sendMessage = async () => state === 'checking'
          ? new Promise(() => {}) : { ok: true, version: '0.1.0', loggedIn: state === 'signed-in' };
      }, state);
      await shot.goto(`chrome-extension://${id}/popup.html`);
      await shot.waitForFunction(state => [...document.querySelectorAll('[role="status"]')].every(el => el.dataset.state === state), state);
      const contrasts = await shot.evaluate(() => {
        const luminance = color => {
          const channels = color.match(/[\d.]+/g).slice(0, 3).map(Number).map(v => {
            const c = v / 255;
            return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
          });
          return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
        };
        return [...document.querySelectorAll('h1, h2, header p, .version, .pill, .hint, button, .privacy')].map(el => {
          let parent = el;
          while (getComputedStyle(parent).backgroundColor === 'rgba(0, 0, 0, 0)') parent = parent.parentElement;
          const fg = luminance(getComputedStyle(el).color);
          const bg = luminance(getComputedStyle(parent).backgroundColor);
          return { text: el.textContent.trim(), ratio: (Math.max(fg, bg) + .05) / (Math.min(fg, bg) + .05) };
        });
      });
      for (const { text, ratio } of contrasts) assert.ok(ratio >= 4.5, `WCAG AA contrast: ${text} = ${ratio}`);
      await shot.locator('body').screenshot({ path: resolve(directory, `popup-${state}.png`) });
      await shot.close();
    }
  }
  console.log('MV3 smoke PASS: worker, popup, KBTT PING, OH login/PING, OH_FETCH through built web bridge; synthetic responses only');
} finally {
  await context.close();
  if (dirname(resolve(profile)) !== profileRoot) throw new Error('Unexpected smoke profile path');
  await rm(profile, { recursive: true, force: true });
}
