import type { Metadata } from 'next';
import { UnderDevelopmentView } from '@/components/shell/under-development-view';

export const metadata: Metadata = {
  title: 'Giá phòng — Tân Phương Nam Hotel',
};

export default function RatesPage() {
  return (
    <UnderDevelopmentView
      pageKey="rates"
      groupKey="reservations"
      milestone="M1"
      routePath="/rates"
      showCatalogPreview
    />
  );
}
