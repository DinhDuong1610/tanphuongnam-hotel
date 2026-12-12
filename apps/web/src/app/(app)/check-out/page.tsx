import type { Metadata } from 'next';
import { UnderDevelopmentView } from '@/components/shell/under-development-view';

export const metadata: Metadata = {
  title: 'Check-out — Tân Phương Nam Hotel',
};

export default function CheckOutPage() {
  return (
    <UnderDevelopmentView
      pageKey="checkOut"
      groupKey="reservations"
      milestone="M2"
      routePath="/check-out"
    />
  );
}
