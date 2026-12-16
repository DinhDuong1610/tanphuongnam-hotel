import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const context = await chromium.launchPersistentContext(
  fileURLToPath(new URL('../node_modules/.smoke-profile', import.meta.url)),
  { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`] },
);
try {
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker', { timeout: 15_000 });
  const id = new URL(worker.url()).hostname;
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`chrome-extension://${id}/popup.html`);
  await page.waitForFunction(() => /No|Không/.test(document.querySelector('#status').textContent), undefined, { timeout: 10_000 });
  assert.match(await page.locator('#version').textContent(), /0\.1\.0/);
  assert.deepEqual(errors, []);
  const ping = await page.evaluate(() => chrome.runtime.sendMessage({ type: 'PING' }));
  assert.deepEqual(ping, { ok: true, version: '0.1.0', loggedIn: false });
  console.log('MV3 smoke PASS: service worker loaded; popup rendered; PING loggedIn=false; no page errors');
} finally {
  await context.close();
}
