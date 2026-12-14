import type { Metadata } from 'next';
import { InvoicesView } from '@/components/finance/invoices-view';

export const metadata: Metadata = {
  title: 'Danh sách thanh toán — Tân Phương Nam Hotel',
};

export default function InvoicesPage() {
  return <InvoicesView />;
}
