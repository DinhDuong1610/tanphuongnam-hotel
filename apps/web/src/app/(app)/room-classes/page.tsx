import type { Metadata } from 'next';
import { RatesView } from '@/components/rates/rates-view';

export const metadata: Metadata = {
  title: 'Giá phòng — Tân Phương Nam Hotel',
};

export default function RoomClassesPage() {
  return <RatesView />;
}
