import type { Metadata } from 'next';
import { UnderDevelopmentView } from '@/components/shell/under-development-view';

export const metadata: Metadata = {
  title: 'Tiền sảnh — Tân Phương Nam Hotel',
};

export default function FrontdeskPage() {
  return (
    <UnderDevelopmentView
      pageKey="frontdesk"
      groupKey="hotel"
      milestone="M1"
      routePath="/frontdesk"
      showCatalogPreview
    />
  );
}
