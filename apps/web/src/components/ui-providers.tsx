'use client';

import type * as React from 'react';
import { Toaster, TooltipProvider } from '@tpn/ui';

export function UiProviders({ children }: { children: React.ReactNode }) {
  return (
    <TooltipProvider delayDuration={200}>
      {children}
      <Toaster />
    </TooltipProvider>
  );
}
