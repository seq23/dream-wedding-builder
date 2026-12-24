import Image from 'next/image';
import type { Product } from '@/lib/products';
import { CheckoutButton } from './CheckoutButton';
import { PARENT_HOST, hrefFrom } from '@/lib/site-config';
import { SiteLink } from '@/components/SiteLink';

const cardImages: Record<string,string> = {
  'seating-chart-maker':'/product-images/merch/seating-chart-maker-card.png',
  'budget-spreadsheet':'/product-images/merch/budget-spreadsheet-card.png',
  'timeline-template':'/product-images/merch/timeline-template-card.png',
  'checklist-pdf':'/product-images/merch/checklist-pdf-card.png'
};

// fromHost: the host the card renders on. Products owned by a sibling host are
// linked at their final URL there, not through the middleware's cross-host 308.
export function ProductCard({ product, compact=false, fromHost=PARENT_HOST }: { product: Product; compact?: boolean; fromHost?: string }) {
  const href = hrefFrom(fromHost, product.route);
  const image = cardImages[product.id] || ('image' in product ? product.image : '');
  return <article className="group flex h-full flex-col overflow-hidden rounded-[12px] border border-charcoal/10 bg-white shadow-soft transition duration-300 hover:-translate-y-1 hover:shadow-soft">
    {image && <SiteLink href={href} className="relative block aspect-[14/9] overflow-hidden bg-linen"><Image src={image} alt={`${product.name} — $${product.price} one-time`} fill sizes="(max-width:768px) 100vw, (max-width:1200px) 50vw, 25vw" className="object-cover transition duration-500 group-hover:scale-[1.025]"/></SiteLink>}
    <div className="flex flex-1 flex-col p-5 md:p-6">
      <div className="flex items-start justify-between gap-3"><p className="text-xs font-bold uppercase tracking-[.2em] text-midnight-muted">Editable wedding tool</p><span className="rounded-full bg-linen px-3 py-1 text-xs font-bold">${product.price}</span></div>
      <h3 className="mt-3 font-serif text-3xl leading-tight"><SiteLink href={href}>{product.name}</SiteLink></h3>
      {'headline' in product && <p className="mt-2 font-semibold leading-6">{product.headline}</p>}
      {!compact && 'sub' in product && <p className="mt-3 flex-1 text-sm leading-6 text-charcoal/68">{product.sub}</p>}
      <div className="mt-5 grid gap-3">
        <CheckoutButton sku={product.sku} price={product.price} productName={product.name}/>
        <SiteLink className="inline-flex min-h-11 items-center justify-center rounded-2xl border border-charcoal/15 bg-white px-4 py-3 text-sm font-bold transition hover:bg-linen" href={href}>See {product.name} details →</SiteLink>
      </div>
      <p className="mt-3 text-center text-xs text-midnight-muted">One-time purchase • No subscription</p>
    </div>
  </article>;
}
