import type { Metadata } from 'next';
import { FrontdeskBoard } from '@/components/frontdesk/frontdesk-board';

export const metadata: Metadata = {
  title: 'Tiền sảnh — Tân Phương Nam Hotel',
};

export default function FrontdeskPage() {
  return <FrontdeskBoard />;
}
