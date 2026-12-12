import type { Metadata } from 'next';
import { UnderDevelopmentView } from '@/components/shell/under-development-view';

export const metadata: Metadata = {
  title: 'Khai báo lưu trú — Tân Phương Nam Hotel',
};

export default function ResidencePage() {
  return (
    <UnderDevelopmentView
      pageKey="residence"
      groupKey="residence"
      milestone="M3"
      routePath="/residence"
    />
  );
}
