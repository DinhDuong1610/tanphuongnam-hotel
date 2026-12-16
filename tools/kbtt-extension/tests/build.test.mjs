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
  expect(manifest.host_permissions).toEqual(['https://hotel.test/*', 'http://localhost:3001/*', 'https://tbltkbtt.bocongan.gov.vn/*', 'https://api-tbltkbtt.bocongan.gov.vn/*']);
  expect(manifest.permissions).toEqual(['tabs', 'scripting', 'storage', 'alarms']);
  expect(manifest).not.toHaveProperty('externally_connectable');
  for (const filename of [manifest.background.service_worker, manifest.action.default_popup, ...manifest.content_scripts[0].js, 'popup.js']) {
    expect((await readFile(new URL(filename, dist), 'utf8')).length).toBeGreaterThan(0);
  }
  const content = await readFile(new URL('content.js', dist), 'utf8');
  expect(content).toContain('https://hotel.test');
  expect(content).not.toMatch(/\brequire\(/);
});
