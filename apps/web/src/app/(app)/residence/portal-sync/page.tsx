import type { Metadata } from 'next';
import { PortalSyncView } from '@/components/portal-sync/portal-sync-view';

export const metadata: Metadata = {
  title: 'Đồng bộ cổng khai báo — Tân Phương Nam Hotel',
};

export default function PortalSyncPage() {
  return <PortalSyncView />;
}
