import type { Metadata } from 'next';
import { UiShowcase } from './ui-showcase';

export const metadata: Metadata = {
  title: 'Design System (/dev/ui) — Tân Phương Nam Hotel',
};

export default function DevUiPage() {
  return <UiShowcase />;
}
