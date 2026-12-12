import type { Metadata } from 'next';
import { UnderDevelopmentView } from '@/components/shell/under-development-view';

export const metadata: Metadata = {
  title: 'Buồng phòng — Tân Phương Nam Hotel',
};

export default function HousekeepingPage() {
  return (
    <UnderDevelopmentView
      pageKey="housekeeping"
      groupKey="hotel"
      milestone="M2"
      routePath="/housekeeping"
    />
  );
}
