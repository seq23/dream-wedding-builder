import { COMPARED_SLUG, promoCodePages } from '@/data/promo-code-pages';
import { PARENT_HOST, hrefFrom } from '@/lib/site-config';
import { SiteLink } from '@/components/SiteLink';

// Body links to the "<rival> promo code" and "<rival> alternative" pages from pages search engines already visit (22 Dec 2026):
// the footer directory alone had left all four "Discovered, currently not indexed".
export function PromoCodeLinks() {
  return <section className="rounded-[12px] border border-charcoal/10 bg-white p-5 md:p-7 print:hidden" data-testid="promo-links">
    <h2 className="font-serif text-2xl md:text-3xl">Searching for a wedding promo code or an alternative?</h2>
    <p className="mt-2 text-sm leading-6 text-charcoal/75">We don’t sell other companies’ codes. These pages say what we read about each one, and what our planner does for $0.</p>
    <ul className="mt-3 grid gap-x-6 gap-y-3 md:grid-cols-2">
      {promoCodePages.map((page) => <li key={page.slug}><SiteLink href={hrefFrom(PARENT_HOST, `/${page.slug}`)} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">{page.directoryLabel}</SiteLink></li>)}
      <li><SiteLink href={hrefFrom(PARENT_HOST, `/${COMPARED_SLUG}`)} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">Wedding planning apps compared</SiteLink></li>
    </ul>
  </section>;
}
