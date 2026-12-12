import * as React from 'react';
import type { Metadata } from 'next';
import { Spinner } from '@tpn/ui';
import { LoginForm } from '@/components/auth/login-form';

export const metadata: Metadata = {
  title: 'Đăng nhập — Tân Phương Nam Hotel',
};

export default function LoginPage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[var(--color-bg)]">
          <Spinner size="md" />
        </div>
      }
    >
      <LoginForm />
    </React.Suspense>
  );
}
