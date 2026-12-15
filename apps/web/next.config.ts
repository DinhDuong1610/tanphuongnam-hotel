import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Self-contained server bundle for the production Docker image (apps/web/Dockerfile).
  output: 'standalone',
  cacheComponents: true,
  partialPrefetching: true,
  reactCompiler: true,
  experimental: {
    instantInsights: {
      validationLevel: 'manual-warning',
    },
  },
  allowedDevOrigins: ['localhost', '127.0.0.1'],
  transpilePackages: ['@tpn/contracts', '@tpn/ui'],
  turbopack: {
    resolveAlias: {
      '@/mocks/browser-entry': {
        browser: './src/mocks/browser.ts',
      },
    },
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
        ],
      },
      {
        source: '/sw.js',
        headers: [
          {
            key: 'Content-Type',
            value: 'application/javascript; charset=utf-8',
          },
          {
            key: 'Cache-Control',
            value: 'no-cache, no-store, must-revalidate',
          },
          {
            key: 'Content-Security-Policy',
            value: "default-src 'self'; script-src 'self'",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
