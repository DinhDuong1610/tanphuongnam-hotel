import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AuthGuard } from '@/components/auth/auth-guard';
import { UnderDevelopmentView } from '@/components/shell/under-development-view';
import { features } from '@/lib/features';

export const metadata: Metadata = {
  title: 'Khai báo lưu trú — Tân Phương Nam Hotel',
};

export default function ResidencePage() {
  if (!features.residence) {
    notFound();
  }

  return (
    <AuthGuard>
      <UnderDevelopmentView
        pageKey="residence"
        groupKey="residence"
        milestone="M3"
        routePath="/residence"
      />
    </AuthGuard>
  );
}
