'use client';

import * as React from 'react';
import { useParams } from 'next/navigation';
import { Spinner } from '@tpn/ui';
import { ReportDetailView } from '@/components/reports/report-detail-view';

function ReportDetailContent() {
  const params = useParams<{ slug: string }>();
  return <ReportDetailView slug={params.slug ?? ''} />;
}

export default function ReportDetailPage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex min-h-[40vh] items-center justify-center">
          <Spinner size="md" />
        </div>
      }
    >
      <ReportDetailContent />
    </React.Suspense>
  );
}
