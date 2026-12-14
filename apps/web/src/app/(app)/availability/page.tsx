'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Button, PageHeader } from '@tpn/ui';
import { ArrowLeft } from 'lucide-react';
import { AvailabilityPanel } from '@/components/reservations/availability-panel';

export default function AvailabilityPage() {
  const tPages = useTranslations('pages.availability');
  const tNav = useTranslations('nav.items');
  const tCommon = useTranslations('common');

  return (
    <div className="flex flex-col">
      <PageHeader
        title={tPages('title')}
        description={tPages('description')}
        breadcrumbs={[
          { label: tCommon('home'), href: '/frontdesk' },
          { label: tNav('availability') },
        ]}
        actions={
          <Button variant="outline" size="sm" asChild leftIcon={<ArrowLeft className="h-3.5 w-3.5" />}>
            <Link href="/frontdesk">{tCommon('backToFrontdesk')}</Link>
          </Button>
        }
      />

      <div className="mx-auto w-full max-w-[1440px] px-4 py-4 sm:px-6">
        <AvailabilityPanel />
      </div>
    </div>
  );
}
