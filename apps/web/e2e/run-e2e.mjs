import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const webRoot = path.resolve(import.meta.dirname, '..');
const playwrightCli = path.join(
  path.dirname(require.resolve('@playwright/test/package.json')),
  'cli.js',
);
const rawArgs = process.argv.slice(2);

const hasExplicitConfig = rawArgs.some(
  (arg) => arg === '-c' || arg === '--config' || arg.startsWith('--config='),
);

function runPlaywright(args) {
  const result = spawnSync(process.execPath, [playwrightCli, 'test', ...args], {
    cwd: webRoot,
    stdio: 'inherit',
  });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

function clearNextDevCache() {
  const devCacheDir = path.join(webRoot, '.next', 'dev');
  if (fs.existsSync(devCacheDir)) {
    fs.rmSync(devCacheDir, { recursive: true, force: true });
  }
}

// Workspace packages are consumed from dist/; rebuild them so e2e never runs against stale UI/contracts.
function buildWorkspaceDeps() {
  const result = spawnSync('npm', ['run', 'build', '-w', '@tpn/contracts', '-w', '@tpn/ui'], {
    cwd: path.resolve(webRoot, '..', '..'),
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

buildWorkspaceDeps();

if (hasExplicitConfig) {
  runPlaywright(rawArgs);
} else {
  const specArgs = rawArgs.filter((arg) => !arg.startsWith('-') && arg.includes('.spec.'));
  const onlyFlagsOff =
    specArgs.length > 0 && specArgs.every((arg) => path.basename(arg).startsWith('flags-off-'));
  const onlyFlagsOn =
    specArgs.length > 0 && specArgs.every((arg) => !path.basename(arg).startsWith('flags-off-'));

  if (onlyFlagsOff) {
    clearNextDevCache();
    runPlaywright(['--config=playwright.flags-off.config.ts', ...rawArgs]);
  } else if (onlyFlagsOn) {
    runPlaywright(rawArgs);
  } else {
    // Run flags-on suite first, then clear Turbopack dev cache so NEXT_PUBLIC_* flags
    // are re-inlined cleanly as OFF without running two Next.js servers simultaneously.
    runPlaywright(rawArgs);
    clearNextDevCache();
    runPlaywright(['--config=playwright.flags-off.config.ts', ...rawArgs]);
  }
}
