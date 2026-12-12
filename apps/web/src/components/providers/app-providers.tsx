'use client';

import * as React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { Toaster, TooltipProvider } from '@tpn/ui';
import { LocaleProvider } from '@/i18n/locale-provider';
import { createAppQueryClient } from '@/lib/api';
import { MswReadyProvider } from '@/lib/api/msw-context';

const isMockingEnabled = process.env.NEXT_PUBLIC_API_MOCKING === 'enabled';

function MswInitializer({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = React.useState(!isMockingEnabled);

  React.useEffect(() => {
    let active = true;

    if (isMockingEnabled) {
      void import('@/mocks/browser-entry')
        .then(({ startMockWorker }) => startMockWorker())
        .catch(() => undefined)
        .finally(() => {
          if (active) setReady(true);
        });
      return () => {
        active = false;
      };
    }

    if (
      process.env.NODE_ENV === 'production' &&
      typeof navigator !== 'undefined' &&
      'serviceWorker' in navigator
    ) {
      void navigator.serviceWorker
        .register('/sw.js', { scope: '/', updateViaCache: 'none' })
        .catch(() => undefined);
    }

    return () => {
      active = false;
    };
  }, []);

  return <MswReadyProvider value={ready}>{children}</MswReadyProvider>;
}

export function AppProviders({ children }: { children: React.ReactNode }) {
  const [queryClient] = React.useState(() => createAppQueryClient());

  return (
    <QueryClientProvider client={queryClient}>
      <LocaleProvider>
        <TooltipProvider delayDuration={200}>
          <MswInitializer>{children}</MswInitializer>
          <Toaster />
        </TooltipProvider>
      </LocaleProvider>
    </QueryClientProvider>
  );
}
