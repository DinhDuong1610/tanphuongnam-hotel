import type { Metadata } from 'next';
import { UnderDevelopmentView } from '@/components/shell/under-development-view';

export const metadata: Metadata = {
  title: 'Phiếu chi — Tân Phương Nam Hotel',
};

export default function VouchersPage() {
  return (
    <UnderDevelopmentView
      pageKey="vouchers"
      groupKey="payments"
      milestone="M2"
      routePath="/vouchers"
    />
  );
}
