import type { Metadata } from 'next';
import { ComparedApps, comparedMetadata } from '@/components/ComparedApps';

export const metadata: Metadata = comparedMetadata();

export default function Page() {
  return <ComparedApps />;
}
