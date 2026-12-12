'use client';

import { useParams } from 'next/navigation';
import { UnderDevelopmentView } from '@/components/shell/under-development-view';

export default function ReservationDetailPage() {
  const params = useParams<{ id: string }>();
  return (
    <UnderDevelopmentView
      pageKey="reservationDetail"
      groupKey="reservations"
      milestone="M1"
      routePath={`/reservations/${params.id ?? ''}`}
    />
  );
}
