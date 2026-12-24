import { TRADITION_PAGES, traditionPageBySlug } from '@/data/tradition-pages';
import { hrefFrom } from '@/lib/site-config';
import { StoreBadges } from '@/components/StoreBadges';
import { SiteLink } from '@/components/SiteLink';

// On every tradition page: the seven traditions the planner covers (this page marked), and the app's
// Tradition Pack with the official store badges. Web linking to the app is allowed; no app price is
// named on the web (the app's price is the stores').
export function TraditionLinks({ host, slug }: { host: string; slug: string }) {
  const here = traditionPageBySlug(slug);
  if (!here) return null;
  return <>
    <section className="no-print rounded-[12px] border border-charcoal/10 bg-white p-7 md:p-9" data-testid="tradition-links">
      <h2 className="font-serif text-4xl">Planning a different tradition?</h2>
      <p className="mt-4 text-base leading-7 text-charcoal/70">One plan can hold more than one: a family that marries across traditions can date each one on the same calendar. Customs differ by region, family and community, so each page is an outline to check with your officiant or elders.</p>
      <ul className="mt-5 grid gap-3 md:grid-cols-2">{TRADITION_PAGES.map((page) => <li key={page.slug}>
        {page.slug === slug
          ? <span aria-current="page" className="block rounded-2xl bg-linen p-4 font-bold">{page.label} (this page)</span>
          : <SiteLink href={hrefFrom(host, `/${page.slug}`)} className="block rounded-2xl bg-ivory p-4 font-bold transition hover:bg-linen">{page.label} wedding →</SiteLink>}
      </li>)}</ul>
    </section>
    <section className="no-print rounded-[12px] bg-charcoal p-7 text-linen md:p-10" data-testid="tradition-app-cta">
      <p className="text-xs font-bold uppercase tracking-[.22em] text-linen/55">In the Dream Wedding app</p>
      <h2 className="mt-3 font-serif text-4xl md:text-5xl">The {here.label} Tradition Pack, dated from your wedding day</h2>
      <p className="mt-4 max-w-3xl leading-7 text-linen/75">The app adds the sourced {here.label} tasks to the same dated plan as your venue, vendors and payments, so the tradition's tasks sit in the same time windows as the rest of your list. Every task names its source. You can try one free task from each pack first.</p>
      <StoreBadges testId="tradition-store-badges" className="mt-6" />
    </section>
  </>;
}
