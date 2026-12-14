'use client';

import * as React from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { PaymentFolioView } from '@/components/finance/payment-folio-view';

function ReservationFolioRouteInner() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  return (
    <PaymentFolioView
      reservationId={params.id ?? ''}
      initialTab={searchParams.get('tab')}
    />
  );
}

export default function ReservationFolioPage() {
  return (
    <React.Suspense fallback={null}>
      <ReservationFolioRouteInner />
    </React.Suspense>
  );
}
