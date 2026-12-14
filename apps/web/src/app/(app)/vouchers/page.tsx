import type { Metadata } from 'next';
import { VouchersView } from '@/components/finance/vouchers-view';

export const metadata: Metadata = {
  title: 'Phiếu chi — Tân Phương Nam Hotel',
};

export default function VouchersPage() {
  return <VouchersView />;
}
