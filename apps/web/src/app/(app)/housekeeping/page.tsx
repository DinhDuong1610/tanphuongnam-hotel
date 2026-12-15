import type { Metadata } from 'next';
import { HousekeepingView } from '@/components/housekeeping/housekeeping-view';

export const metadata: Metadata = {
  title: 'Buồng phòng — Tân Phương Nam Hotel',
};

export default function HousekeepingPage() {
  return <HousekeepingView />;
}
