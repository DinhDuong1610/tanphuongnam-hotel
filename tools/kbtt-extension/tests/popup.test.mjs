import { beforeAll, afterAll, expect, it, vi } from 'vitest';
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
import { buildExtension } from '../build.mjs';

// Browser startup/teardown can be slow on the shared Windows development machine.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });
let browser;
const firstOrigin = 'https://primary.hotel.test';
beforeAll(async () => {
  const previous = process.env.TPN_WEB_ORIGINS;
  try {
    process.env.TPN_WEB_ORIGINS = `${firstOrigin},https://secondary.hotel.test`;
    await buildExtension();
  } finally {
    if (previous === undefined) delete process.env.TPN_WEB_ORIGINS;
    else process.env.TPN_WEB_ORIGINS = previous;
  }
  browser = await chromium.launch();
});
afterAll(async () => { await browser?.close(); });

async function popup({ state = 'signed-out', locale = 'vi-VN', ohState = state, failOpen = false } = {}) {
  const page = await browser.newPage({ locale, viewport: { width: 340, height: 650 } });
  await page.addInitScript(({ state, ohState, failOpen }) => {
    window.calls = [];
    Object.defineProperty(window, 'chrome', { value: {
      runtime: { sendMessage: async message => {
        window.calls.push(message);
        if (message.type.endsWith('OPEN_LOGIN')) {
          if (failOpen) throw new Error('unavailable');
          return { ok: true };
        }
        const current = message.type === 'OH_PING' ? ohState : state;
        if (current === 'checking') return new Promise(() => {});
        if (current === 'error') throw new Error('unavailable');
        if (current === 'invalid') return { invalid: true };
        return { ok: true, version: '0.1.0', loggedIn: current === 'signed-in' };
      } },
      tabs: { create: async options => {
        window.calls.push(options);
        if (failOpen) throw new Error('unavailable');
      } },
    }, configurable: true });
  }, { state, ohState, failOpen });
  await page.goto(fileURLToPath(new URL('../dist/popup.html', import.meta.url)));
  return page;
}

for (const [state, text] of [['checking', 'Đang kiểm tra'], ['signed-in', 'Đã đăng nhập'], ['signed-out', 'Chưa đăng nhập'], ['error', 'Không thể kết nối']]) {
  it(`renders both Vietnamese cards in ${state} state`, async () => {
    const page = await popup({ state });
    try {
      await page.waitForFunction(state => document.querySelector('#status').dataset.state === state, state);
      for (const id of ['status', 'oh-status']) expect(await page.locator(`#${id}`).textContent()).toBe(text);
      expect(await page.locator('body').evaluate(el => el.getBoundingClientRect().width)).toBe(340);
      expect(await page.locator('html').getAttribute('lang')).toBe('vi');
      expect(await page.locator('#privacy').textContent()).toContain('mật khẩu và phiên đăng nhập không rời trình duyệt');
      expect(await page.locator('body').evaluate(el => el.scrollWidth)).toBe(340);
    } finally { await page.close(); }
  });
}

it('localizes all visible copy for English and handles independent sessions', async () => {
  const page = await popup({ locale: 'en-US', state: 'signed-in', ohState: 'signed-out' });
  try {
    expect(await page.locator('html').getAttribute('lang')).toBe('en');
    expect(await page.title()).toBe('Tân Phương Nam · Data sync');
    expect(await page.locator('#status').textContent()).toBe('Signed in');
    expect(await page.locator('#oh-status').textContent()).toBe('Not signed in');
    expect(await page.locator('#portal-title').textContent()).toBe('Residence declaration portal');
    expect(await page.locator('#web-open').textContent()).toContain('Open Data sync page');
    expect(await page.locator('#privacy').textContent()).toContain('never leave your browser');
    expect(await page.locator('body').evaluate(el => el.scrollWidth)).toBe(340);
  } finally { await page.close(); }
});

it('opens login actions and the first configured web origin with keyboard focus', async () => {
  const page = await popup();
  try {
    await page.keyboard.press('Tab');
    expect(await page.locator('#open').evaluate(el => el === document.activeElement)).toBe(true);
    expect(await page.locator('#open').evaluate(el => getComputedStyle(el).outlineStyle)).toBe('solid');
    await page.keyboard.press('Enter');
    await page.locator('#oh-open').click();
    await page.locator('#web-open').click();
    const calls = await page.evaluate(() => window.calls);
    expect(calls).toContainEqual({ type: 'OPEN_LOGIN' });
    expect(calls).toContainEqual({ type: 'OH_OPEN_LOGIN' });
    expect(calls).toContainEqual({ url: `${firstOrigin}/residence/portal-sync` });
  } finally { await page.close(); }
});

it('reports invalid responses and failed open actions without unhandled errors', async () => {
  const page = await popup({ state: 'invalid', failOpen: true });
  try {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.waitForFunction(() => document.querySelector('#status').dataset.state === 'error');
    await page.locator('#oh-open').click();
    await page.locator('#web-open').click();
    await page.locator('#web-error').waitFor({ state: 'visible' });
    expect(await page.locator('#oh-status').getAttribute('data-state')).toBe('error');
    expect(errors).toEqual([]);
  } finally { await page.close(); }
});
