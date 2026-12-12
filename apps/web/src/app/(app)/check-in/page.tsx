import type { Metadata } from 'next';
import { UnderDevelopmentView } from '@/components/shell/under-development-view';

export const metadata: Metadata = {
  title: 'Check-in — Tân Phương Nam Hotel',
};

export default function CheckInPage() {
  return (
    <UnderDevelopmentView
      pageKey="checkIn"
      groupKey="reservations"
      milestone="M2"
      routePath="/check-in"
    />
  );
}
