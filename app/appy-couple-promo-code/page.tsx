import { notFound } from 'next/navigation';
import { PromoCodePage, promoMetadata } from '@/components/PromoCodePage';
import { promoCodeBySlug } from '@/data/promo-code-pages';

const SLUG = 'appy-couple-promo-code';
export const metadata = promoMetadata(SLUG);

export default function AppyCouplePromoCodePage() {
  const page = promoCodeBySlug(SLUG);
  if (!page) notFound();
  return <PromoCodePage page={page} />;
}
