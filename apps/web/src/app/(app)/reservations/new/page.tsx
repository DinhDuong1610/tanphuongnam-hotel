'use client';

import * as React from 'react';
import { useSearchParams } from 'next/navigation';
import { Spinner } from '@tpn/ui';
import { UnderDevelopmentView } from '@/components/shell/under-development-view';

function NewReservationContent() {
  const searchParams = useSearchParams();
  const isGroup = searchParams.get('kind') === 'group';

  return (
    <UnderDevelopmentView
      pageKey={isGroup ? 'newGroup' : 'newIndividual'}
      groupKey="reservations"
      milestone="M1"
      routePath={isGroup ? '/reservations/new?kind=group' : '/reservations/new?kind=individual'}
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
