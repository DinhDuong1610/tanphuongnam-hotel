import { defineConfig, devices } from '@playwright/test';

const flagsOffEnv: Record<string, string> = {};
for (const [key, value] of Object.entries(process.env)) {
  if (
    value !== undefined &&
    key !== 'NEXT_PUBLIC_FEATURE_RESIDENCE' &&
    key !== 'NEXT_PUBLIC_FEATURE_INVOICES'
  ) {
    flagsOffEnv[key] = value;
  }
}
flagsOffEnv.NEXT_PUBLIC_API_MOCKING = 'enabled';

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/flags-off-*.spec.ts',
  timeout: 60_000,
  expect: {
    timeout: 15_000,
  },
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:3101',
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: 'npx next dev -p 3101',
    url: 'http://localhost:3101/dev/ui',
    reuseExistingServer: false,
    timeout: 120_000,
    env: flagsOffEnv,
  },
});
