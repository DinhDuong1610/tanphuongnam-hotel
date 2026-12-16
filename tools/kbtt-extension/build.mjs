import { build } from 'esbuild';
import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { generateIcons } from './scripts/icons.mjs';

export function webOrigins(value = 'http://localhost:3000') {
  const origins = [...new Set(value.split(',').map(v => v.trim()))];
  for (const origin of origins) {
    const url = new URL(origin);
    if (!['http:', 'https:'].includes(url.protocol) || url.origin !== origin || url.username || url.password || origin.includes('*')) {
      throw new Error('TPN_WEB_ORIGINS must contain exact HTTP(S) origins without paths or wildcards');
    }
  }
  return origins;
}

export async function buildExtension() {
  const origins = webOrigins(process.env.TPN_WEB_ORIGINS);
  const ohOrigins = webOrigins(process.env.TPN_ONEHOTEL_ORIGIN ?? 'http://gialinh.onehotelonline.com');
  if (ohOrigins.length !== 1) throw new Error('TPN_ONEHOTEL_ORIGIN must be one exact origin');
  const oneHotelOrigin = ohOrigins[0];
  const { version } = JSON.parse(await readFile(new URL('./package.json', import.meta.url), 'utf8'));
  await mkdir(new URL('./dist/', import.meta.url), { recursive: true });
  await build({
    absWorkingDir: fileURLToPath(new URL('.', import.meta.url)),
    entryPoints: ['src/content.ts', 'src/worker.ts', 'src/popup.ts'],
    outdir: 'dist', bundle: true, format: 'iife', target: 'chrome120',
    define: { __WEB_ORIGINS__: JSON.stringify(origins), __VERSION__: JSON.stringify(version), __ONEHOTEL_ORIGIN__: JSON.stringify(oneHotelOrigin) },
  });
  const icons = await generateIcons(new URL('./dist/icons/', import.meta.url));
  const manifest = {
    manifest_version: 3, name: 'TPN KBTT Sync', version, minimum_chrome_version: '120',
    permissions: ['tabs', 'scripting', 'storage', 'alarms'],
    host_permissions: [...origins.map(o => `${o}/*`), 'https://tbltkbtt.bocongan.gov.vn/*', 'https://api-tbltkbtt.bocongan.gov.vn/*', `${oneHotelOrigin}/*`],
    background: { service_worker: 'worker.js' },
    content_scripts: [{ matches: origins.map(o => `${o}/*`), js: ['content.js'], run_at: 'document_start', all_frames: false }],
    icons,
    action: { default_popup: 'popup.html', default_title: 'TPN KBTT Sync', default_icon: icons },
  };
  await writeFile(new URL('./dist/manifest.json', import.meta.url), JSON.stringify(manifest, null, 2));
  await copyFile(new URL('./popup.html', import.meta.url), new URL('./dist/popup.html', import.meta.url));
  await copyFile(new URL('./popup.css', import.meta.url), new URL('./dist/popup.css', import.meta.url));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await buildExtension();
