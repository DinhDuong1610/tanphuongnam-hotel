import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { UiShowcase } from './ui-showcase';

export const metadata: Metadata = {
  title: 'Design System (/dev/ui) — Tân Phương Nam Hotel',
};

export default function DevUiPage() {
  // Internal style guide: never exposed in production builds.
  if (process.env.NODE_ENV === 'production') notFound();
  return <UiShowcase />;
}
