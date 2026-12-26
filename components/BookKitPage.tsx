import Image from 'next/image';
import type { BookKit } from '@/lib/book-kits';
import { suite, suitePacks } from '@/lib/products';
import { CheckoutButton } from '@/components/CheckoutButton';
import { hrefFrom } from '@/lib/site-config';
import { ProductDelivery } from '@/components/ProductDelivery';
import { JsonLd } from '@/components/seo/JsonLd';
import { SiteLink } from '@/components/SiteLink';

// The product page of a printable kit (most pair with a Kindle book; a kit with no book_slug pairs with the free guide named in FREE_GUIDES). The route renders it only while the kit is on sale
// (app/products/[slug]/page.tsx); an off-sale kit is unlisted and answers 404.
// The free page each bookless kit pairs with. A bookless kit missing here shows no pairing line.
export const FREE_GUIDES: Record<string, { href: string; label: string }> = {
  'day-of-handoff-pack': { href: '/day-of-coordinator', label: 'How to hand off your wedding day' },
  'contract-red-flag-pack': { href: '/wedding-contract-checklist', label: 'Wedding vendor contract checklist' },
  'closeout-kit': { href: '/name-change-after-marriage', label: 'How to change your name after marriage' }
};

export function BookKitPage({ kit }: { kit: BookKit }) {
  const buy = () => <CheckoutButton sku={kit.sku} price={kit.price} label={`Get ${kit.short} — $${kit.price}`} />;
  const url = `https://${kit.domain}${kit.route}`;
  const productSchema = { '@context': 'https://schema.org', '@type': 'Product', name: kit.name, description: kit.promise, image: kit.gallery.map((preview) => `https://${kit.domain}${preview.src}`), sku: kit.sku, offers: { '@type': 'Offer', price: String(kit.price), priceCurrency: 'USD', availability: 'https://schema.org/InStock', url }, brand: { '@type': 'Brand', name: 'Dream Wedding Builder' } };
  return <div className="space-y-14 pb-24">
    <JsonLd data={productSchema} />
    <section className="rounded-[12px] border border-charcoal/10 bg-white p-6 shadow-soft md:p-10">
      <p className="text-xs font-bold uppercase tracking-[.28em] text-midnight-muted">A Dream Wedding printable kit</p>
      <h1 className="mt-4 font-serif text-5xl leading-[1.02] md:text-6xl">{kit.name}</h1>
      <p className="mt-3 font-serif text-2xl italic">{kit.headline}</p>
      <p className="definition mt-5 max-w-2xl text-lg leading-8 text-charcoal/75">{kit.promise}</p>
      <div className="mt-6 flex flex-wrap items-center gap-4"><p className="font-serif text-5xl">${kit.price}</p><p className="text-sm text-midnight-muted">One-time purchase · {kit.pages}-page printable PDF</p></div>
      {suitePacks.some((pack) => pack.id === kit.id) && <p className="mt-4 font-bold">Also included in the <SiteLink className="underline" href={hrefFrom(kit.domain, '/products/operations-suite')}>${suite.price} Operations Suite</SiteLink>. Buying the suite? You do not need this pack too.</p>}
      <div className="mt-6 max-w-md">{buy()}</div>
      {kit.book_slug
        ? <p className="mt-4 text-sm text-midnight-muted">Made for readers of the Kindle book. <SiteLink className="underline" href={hrefFrom(kit.domain, `/amazon/${kit.book_slug}`)}>Book companion page</SiteLink>.</p>
        : FREE_GUIDES[kit.id]
          ? <p className="mt-4 text-sm text-midnight-muted">Pairs with the free guide. <SiteLink className="underline" href={FREE_GUIDES[kit.id].href}>{FREE_GUIDES[kit.id].label}</SiteLink>.</p>
          : null}
    </section>
    <section><h2 className="font-serif text-4xl">What is inside the kit?</h2><ul className="mt-5 grid gap-3 md:grid-cols-2">{kit.includes.map((item) => <li key={item} className="rounded-2xl bg-white p-4">✓ {item}</li>)}</ul><p className="mt-5 max-w-3xl text-charcoal/70">{kit.limits}</p></section>
    <section id="look-inside"><h2 className="font-serif text-4xl">What do the kit pages look like?</h2><div className="mt-6 grid gap-6 lg:grid-cols-3">{kit.gallery.map((preview) => <figure key={preview.src} className="overflow-hidden rounded-[12px] border border-charcoal/10 bg-white"><div className="relative aspect-[40/27] bg-ivory"><Image src={preview.src} alt={preview.alt} fill sizes="(max-width:1024px) 100vw, 33vw" className="object-contain" /></div><figcaption className="p-5"><h3 className="font-serif text-2xl">{preview.title}</h3><p className="mt-2 text-sm leading-6 text-charcoal/65">{preview.caption}</p></figcaption></figure>)}</div></section>
    <ProductDelivery productId={kit.id} />
    <section className="rounded-[12px] border border-charcoal/10 bg-white p-6 md:p-10"><h2 className="font-serif text-4xl">How do you get the kit?</h2><div className="mt-5 max-w-md">{buy()}</div><p className="mt-4 text-sm text-midnight-muted">An organizing aid, not legal or professional planning advice. Personal-use license.</p></section>
  </div>;
}
