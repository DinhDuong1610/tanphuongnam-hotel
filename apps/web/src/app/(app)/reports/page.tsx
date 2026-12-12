import type { Metadata } from 'next';
import { UnderDevelopmentView } from '@/components/shell/under-development-view';

export const metadata: Metadata = {
  title: 'Báo cáo — Tân Phương Nam Hotel',
};

export default function ReportsPage() {
  return (
    <UnderDevelopmentView
      pageKey="reports"
      groupKey="reports"
      milestone="M3"
      routePath="/reports"
    />
  );
}
