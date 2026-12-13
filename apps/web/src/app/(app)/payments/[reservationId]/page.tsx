'use client';

import { useParams } from 'next/navigation';
import { UnderDevelopmentView } from '@/components/shell/under-development-view';

export default function ReservationPaymentPlaceholderPage() {
  const params = useParams<{ reservationId: string }>();
  return (
    <UnderDevelopmentView
      pageKey="folio"
      groupKey="payments"
      milestone="M2"
      routePath={`/payments/${params.reservationId ?? ''}`}
    />
  );
}
