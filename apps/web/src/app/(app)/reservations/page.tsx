import type { Metadata } from 'next';
import { UnderDevelopmentView } from '@/components/shell/under-development-view';

export const metadata: Metadata = {
  title: 'Tìm kiếm đặt phòng — Tân Phương Nam Hotel',
};

export default function ReservationsPage() {
  return (
    <UnderDevelopmentView
      pageKey="reservations"
      groupKey="reservations"
      milestone="M1"
      routePath="/reservations"
    />
  );
}
