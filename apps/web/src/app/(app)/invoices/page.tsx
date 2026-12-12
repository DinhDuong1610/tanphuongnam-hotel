import type { Metadata } from 'next';
import { UnderDevelopmentView } from '@/components/shell/under-development-view';

export const metadata: Metadata = {
  title: 'Danh sách thanh toán — Tân Phương Nam Hotel',
};

export default function InvoicesPage() {
  return (
    <UnderDevelopmentView
      pageKey="invoices"
      groupKey="payments"
      milestone="M2"
      routePath="/invoices"
    />
  );
}
