import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { promoCodeBySlug } from '@/data/promo-code-pages';
import { PromoCodePage, promoMetadata } from '@/components/PromoCodePage';

const SLUG = 'joy-wedding-promo-code';
export const metadata: Metadata = promoMetadata(SLUG);

export default function Page() {
  const page = promoCodeBySlug(SLUG);
  if (!page) notFound();
  return <PromoCodePage page={page} />;
}
