'use client';

import * as React from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { PaymentFolioView } from '@/components/finance/payment-folio-view';

function PaymentFolioRouteInner() {
  const params = useParams<{ reservationId: string }>();
  const searchParams = useSearchParams();
  return (
    <PaymentFolioView
      reservationId={params.reservationId ?? ''}
      initialTab={searchParams.get('tab')}
    />
  );
}

export default function PaymentFolioPage() {
  return (
    <React.Suspense fallback={null}>
      <PaymentFolioRouteInner />
    </React.Suspense>
  );
}
