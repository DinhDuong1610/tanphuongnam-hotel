'use client';

import * as React from 'react';
import { useSearchParams } from 'next/navigation';
import { Spinner } from '@tpn/ui';
import { IndividualReservationForm } from '@/components/reservations/individual-reservation-form';
import { UnderDevelopmentView } from '@/components/shell/under-development-view';

function NewReservationContent() {
  const searchParams = useSearchParams();
  const isGroup = searchParams.get('kind') === 'group';

  if (isGroup) {
    return (
      <UnderDevelopmentView
        pageKey="newGroup"
        groupKey="reservations"
        milestone="M1"
        routePath="/reservations/new?kind=group"
      />
    );
  }

  return (
    <IndividualReservationForm
      initialRoomId={searchParams.get('roomId')}
      initialFrom={searchParams.get('from')}
      initialTo={searchParams.get('to')}
    />
  );
}

export default function NewReservationPage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex min-h-[40vh] items-center justify-center">
          <Spinner size="md" />
        </div>
      }
    >
      <NewReservationContent />
    </React.Suspense>
  );
}
