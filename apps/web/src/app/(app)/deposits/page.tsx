import type { Metadata } from 'next';
import { UnderDevelopmentView } from '@/components/shell/under-development-view';

export const metadata: Metadata = {
  title: 'Đặt cọc — Tân Phương Nam Hotel',
};

export default function DepositsPage() {
  return (
    <UnderDevelopmentView
      pageKey="deposits"
      groupKey="payments"
      milestone="M2"
      routePath="/deposits"
    />
  );
}
