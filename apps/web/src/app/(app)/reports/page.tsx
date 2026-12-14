import type { Metadata } from 'next';
import { ReportsIndexView } from '@/components/reports/reports-index-view';

export const metadata: Metadata = {
  title: 'Báo cáo — Tân Phương Nam Hotel',
};

export default function ReportsPage() {
  return <ReportsIndexView />;
}
