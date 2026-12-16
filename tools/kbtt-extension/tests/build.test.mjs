import { afterEach, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { buildExtension, webOrigins } from '../build.mjs';

const initial = process.env.TPN_WEB_ORIGINS;
afterEach(() => {
  if (initial === undefined) delete process.env.TPN_WEB_ORIGINS;
  else process.env.TPN_WEB_ORIGINS = initial;
});
it('validates exact origins and deduplicates the build input', () => {
  expect(webOrigins()).toEqual(['http://localhost:3000']);
  expect(webOrigins('https://hotel.test, http://localhost:3001,https://hotel.test')).toEqual(['https://hotel.test', 'http://localhost:3001']);
  for (const bad of ['', '*', 'https://*.test', 'https://hotel.test/path', 'https://hotel.test/', 'https://user:pass@hotel.test', 'file:///local']) {
    expect(() => webOrigins(bad)).toThrow();
  }
});
it('builds a complete MV3 bundle with configured origins and no remote scripts', async () => {
  process.env.TPN_WEB_ORIGINS = 'https://hotel.test,http://localhost:3001';
  await buildExtension();
  const dist = new URL('../dist/', import.meta.url);
  const manifest = JSON.parse(await readFile(new URL('manifest.json', dist), 'utf8'));
  expect(manifest.manifest_version).toBe(3);
  expect(manifest.content_scripts[0].matches).toEqual(['https://hotel.test/*', 'http://localhost:3001/*']);
  expect(manifest.host_permissions).toEqual(['https://hotel.test/*', 'http://localhost:3001/*', 'https://tbltkbtt.bocongan.gov.vn/*', 'https://api-tbltkbtt.bocongan.gov.vn/*', 'http://gialinh.onehotelonline.com/*']);
  expect(manifest.permissions).toEqual(['tabs', 'scripting', 'storage', 'alarms']);
  expect(manifest.action.default_icon).toEqual(manifest.icons);
  expect(Object.keys(manifest.icons)).toEqual(['16', '32', '48', '128']);
  for (const size of [16, 32, 48, 128]) {
    const png = await readFile(new URL(manifest.icons[size], dist));
    expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    expect(png.readUInt32BE(16)).toBe(size);
    expect(png.readUInt32BE(20)).toBe(size);
  }
  expect(await readFile(new URL('popup.css', dist), 'utf8')).toContain('#c84b18');
  expect(manifest).not.toHaveProperty('externally_connectable');
  for (const filename of [manifest.background.service_worker, manifest.action.default_popup, ...manifest.content_scripts[0].js, 'popup.js']) {
    expect((await readFile(new URL(filename, dist), 'utf8')).length).toBeGreaterThan(0);
  }
  const content = await readFile(new URL('content.js', dist), 'utf8');
  expect(content).toContain('https://hotel.test');
  expect(content).not.toMatch(/\brequire\(/);
});

it('supports one exact configurable One Hotel origin', async () => {
  const previous = process.env.TPN_ONEHOTEL_ORIGIN;
  try {
    process.env.TPN_ONEHOTEL_ORIGIN = 'https://legacy.test';
    await buildExtension();
    const manifest = JSON.parse(await readFile(new URL('../dist/manifest.json', import.meta.url), 'utf8'));
    expect(manifest.host_permissions).toContain('https://legacy.test/*');
    expect(manifest.host_permissions).not.toContain('http://gialinh.onehotelonline.com/*');
    process.env.TPN_ONEHOTEL_ORIGIN = 'https://a.test,https://b.test';
    await expect(buildExtension()).rejects.toThrow('one exact origin');
  } finally {
    if (previous === undefined) delete process.env.TPN_ONEHOTEL_ORIGIN;
    else process.env.TPN_ONEHOTEL_ORIGIN = previous;
  }
});
