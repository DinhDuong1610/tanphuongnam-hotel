'use client';

import { useParams } from 'next/navigation';
import { UnderDevelopmentView } from '@/components/shell/under-development-view';

export default function ReservationFolioPage() {
  const params = useParams<{ id: string }>();
  return (
    <UnderDevelopmentView
      pageKey="folio"
      groupKey="payments"
      milestone="M2"
      routePath={`/reservations/${params.id ?? ''}/folio`}
    />
  );
}
