import type { Metadata } from 'next';
import { ReservationsSearchView } from '@/components/reservations/reservations-search-view';

export const metadata: Metadata = {
  title: 'Tìm kiếm đặt phòng — Tân Phương Nam Hotel',
};

export default function ReservationsPage() {
  return <ReservationsSearchView />;
}
