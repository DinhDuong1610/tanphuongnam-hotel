'use client';

import * as React from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { Spinner } from '@tpn/ui';
import { ReservationDetailView } from '@/components/reservations/reservation-detail-view';

function ReservationDetailContent() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  return (
    <ReservationDetailView
      reservationId={params.id ?? ''}
      initialTab={searchParams.get('tab')}
      initialRoomId={searchParams.get('roomId')}
    />
  );
}

export default function ReservationDetailPage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex min-h-[40vh] items-center justify-center">
          <Spinner size="md" />
        </div>
      }
    >
      <ReservationDetailContent />
    </React.Suspense>
  );
}
