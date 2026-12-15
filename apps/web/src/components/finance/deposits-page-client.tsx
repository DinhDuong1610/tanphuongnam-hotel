'use client';

import { useSearchParams } from 'next/navigation';
import { DepositsView } from './deposits-view';

export function DepositsViewWrapper() {
  const searchParams = useSearchParams();
  return <DepositsView initialReservationId={searchParams.get('reservationId')} />;
}
