import * as React from 'react';
import type { Metadata } from 'next';
import { Spinner } from '@tpn/ui';
import { ChangePasswordForm } from '@/components/auth/change-password-form';

export const metadata: Metadata = {
  title: 'Đổi mật khẩu — Tân Phương Nam Hotel',
};

export default function ChangePasswordPage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex min-h-[50vh] items-center justify-center">
          <Spinner size="md" />
        </div>
      }
    >
      <ChangePasswordForm />
    </React.Suspense>
  );
}
