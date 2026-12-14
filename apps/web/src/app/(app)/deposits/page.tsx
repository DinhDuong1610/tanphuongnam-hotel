import * as React from 'react';
import type { Metadata } from 'next';
import { DepositsViewWrapper } from '@/components/finance/deposits-page-client';

export const metadata: Metadata = {
  title: 'Đặt cọc — Tân Phương Nam Hotel',
};

export default function DepositsPage() {
  return (
    <React.Suspense fallback={null}>
      <DepositsViewWrapper />
    </React.Suspense>
  );
}
