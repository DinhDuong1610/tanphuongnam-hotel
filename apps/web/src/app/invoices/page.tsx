import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AuthGuard } from '@/components/auth/auth-guard';
import { InvoicesView } from '@/components/finance/invoices-view';
import { features } from '@/lib/features';

export const metadata: Metadata = {
  title: 'Danh sách thanh toán — Tân Phương Nam Hotel',
};

export default function InvoicesPage() {
  if (!features.invoices) {
    notFound();
  }

  return (
    <AuthGuard>
      <InvoicesView />
    </AuthGuard>
  );
}
