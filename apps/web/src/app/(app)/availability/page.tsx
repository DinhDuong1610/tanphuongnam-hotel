import type { Metadata } from 'next';
import { UnderDevelopmentView } from '@/components/shell/under-development-view';

export const metadata: Metadata = {
  title: 'Tìm phòng trống — Tân Phương Nam Hotel',
};

export default function AvailabilityPage() {
  return (
    <UnderDevelopmentView
      pageKey="availability"
      groupKey="reservations"
      milestone="M1"
      routePath="/availability"
    />
  );
}
