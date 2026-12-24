import { notFound } from 'next/navigation';
import { PromoCodePage, promoMetadata } from '@/components/PromoCodePage';
import { promoCodeBySlug } from '@/data/promo-code-pages';

const SLUG = 'planning-wedding-promo-code';
export const metadata = promoMetadata(SLUG);

export default function PlanningWeddingPromoCodePage() {
  const page = promoCodeBySlug(SLUG);
  if (!page) notFound();
  return <PromoCodePage page={page} />;
}
