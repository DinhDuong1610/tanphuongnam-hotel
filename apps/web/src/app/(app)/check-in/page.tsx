import type { Metadata } from 'next';
import { CheckInListView } from '@/components/stays/checkin-list-view';

export const metadata: Metadata = {
  title: 'Check-in — Tân Phương Nam Hotel',
};

export default function CheckInPage() {
  return <CheckInListView />;
}
