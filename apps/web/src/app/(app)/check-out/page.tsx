import type { Metadata } from 'next';
import { CheckOutListView } from '@/components/stays/checkout-list-view';

export const metadata: Metadata = {
  title: 'Check-out — Tân Phương Nam Hotel',
};

export default function CheckOutPage() {
  return <CheckOutListView />;
}
