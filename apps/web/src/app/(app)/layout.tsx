import type * as React from 'react';
import { AuthGuard } from '@/components/auth/auth-guard';

export const instant = false;

export default function AuthenticatedAppLayout({ children }: { children: React.ReactNode }) {
  return <AuthGuard>{children}</AuthGuard>;
}
