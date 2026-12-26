'use client';
import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { PlannerCtaProvider } from '@/components/PlannerCta';
import { PLANNER_ABSOLUTE, PLANNER_ROUTE } from '@/lib/planner-seed';
import type { DirectoryLink } from '@/lib/site-directory';
import { StoreBadges, storeTrademarkLine } from '@/components/StoreBadges';
import { SiteA, SiteLink } from '@/components/SiteLink';

const products = [
  { label: 'Wedding Seating Chart Maker — $14', href: 'https://weddingseatingchartmaker.com/products/seating-chart-maker' },
  { label: 'Wedding Budget Spreadsheet — $12', href: 'https://weddingbudgetspreadsheet.com/products/budget-spreadsheet' },
  { label: 'Wedding Timeline Template — $12', href: 'https://weddingtimelinetemplate.com/products/timeline-template' },
  { label: 'Wedding Checklist PDF — $9', href: 'https://weddingplannerfree.com/products/checklist-pdf' },
  { label: 'Dream Wedding Operations Suite — $39', href: 'https://weddingplannerfree.com/shop' }
];
// Each domain's banner opens the Builder at the step that matches what the reader
// came to that domain for (her ask, 6 Nov 2026: "link them to the right pages").
// The link is always to the Builder's one canonical URL on weddingplannerfree.com.
export const builderStepLinks: Record<string, { label: string; href: string }> = {
  'weddingplannerfree.com': { label: 'Get your dated wedding plan →', href: `${PLANNER_ABSOLUTE}#your-date` },
  'weddingbudgetspreadsheet.com': { label: 'Pressure-test your budget in the planner →', href: `${PLANNER_ABSOLUTE}?focus=Budget+%2B+Tradeoffs#step-3` },
  'weddingtimelinetemplate.com': { label: 'Get your dated wedding timeline →', href: `${PLANNER_ABSOLUTE}#your-date` },
  'weddingseatingchartmaker.com': { label: 'Start with your guest count in the planner →', href: `${PLANNER_ABSOLUTE}#step-0` }
};

const siteLinks: Record<string, { label: string; hub: string; product: string }> = {
  'weddingplannerfree.com': { label: 'Wedding Checklist', hub: '/wedding-checklist', product: '/products/checklist-pdf#look-inside' },
  'weddingbudgetspreadsheet.com': { label: 'Wedding Budget', hub: '/wedding-budget-spreadsheet', product: '/products/budget-spreadsheet#look-inside' },
  'weddingtimelinetemplate.com': { label: 'Wedding Timeline', hub: '/wedding-timeline-template', product: '/products/timeline-template#look-inside' },
  'weddingseatingchartmaker.com': { label: 'Wedding Seating', hub: '/wedding-seating-chart', product: '/products/seating-chart-maker#look-inside' }
};

export function AppShell({ children, siteHost, directory = [] }: { children: ReactNode; siteHost: string; directory?: DirectoryLink[] }) {
  const [open, setOpen] = useState(false);
  // On the planner itself the banner's "Open the free wedding planner" pointed at the
  // page the couple was already on (hostile review, 6 Nov 2026).
  const pathname = usePathname() ?? '';
  const onPlanner = pathname === PLANNER_ROUTE;
  // Apple allows one App Store badge per layout: /app shows its own, so the footer band steps aside there.
  const showAppBand = pathname !== '/app' && storeTrademarkLine() !== null;
  const site = siteLinks[siteHost] ?? siteLinks['weddingplannerfree.com'];
  // Grouped in render order; lib/site-directory.ts already sorted by group.
  const directoryGroups = directory.reduce<{ group: string; links: DirectoryLink[] }[]>((groups, link) => {
    const last = groups[groups.length - 1];
    if (last && last.group === link.group) last.links.push(link); else groups.push({ group: link.group, links: [link] });
    return groups;
  }, []);
  const currentHome = siteHost === 'weddingplannerfree.com' ? '/' : site.hub;
  return <div className="min-h-screen">
    {/* The most valuable slot on the site - full width, above the nav, on every page
        of every domain - used to carry a purchase-anxiety reducer aimed at people
        who had not decided to buy anything. It now carries the free tool, which is
        the thing a search visitor can actually use on arrival. "Look inside the
        files" is still one click away in the nav, the footer, and on every product
        page, where it answers a question the reader has by then actually asked. */}
    {/* Sells the browser planner and names the app. Never "no app" here: it sat on every page, and readers and AI assistants took it as "there is no app" (25 Dec 2026). */}
    {onPlanner || pathname === '/app' ? null : <div data-testid="planner-banner" className="no-print bg-blue-soft px-4 py-2.5 text-center text-[13px] font-semibold text-charcoal">No account needed, on the web or in our free app. <SiteA href={(builderStepLinks[siteHost] ?? builderStepLinks['weddingplannerfree.com']).href} data-testid="planner-banner-link" className="ml-1 font-bold text-blue underline underline-offset-4">{(builderStepLinks[siteHost] ?? builderStepLinks['weddingplannerfree.com']).label}</SiteA></div>}
    <header className="no-print sticky top-0 z-50 border-b border-charcoal/10 bg-ivory/95 backdrop-blur-xl">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-4 py-4 md:px-6">
        <SiteLink href={currentHome} className="inline-flex min-h-11 shrink-0 items-center">{/* eslint-disable-next-line @next/next/no-img-element */}<img src="/brand/dream-wedding-logo.svg" alt="Dream Wedding Builder" width={210} height={38} className="block h-[38px] w-auto md:h-[44px]" /></SiteLink>
        <nav className="hidden flex-1 flex-wrap items-center justify-end gap-x-0.5 whitespace-nowrap lg:flex" aria-label="Primary navigation"><SiteLink className="rounded-xl px-3 py-2 text-[13px] font-semibold transition hover:bg-white" href={site.hub}>{site.label} Hub</SiteLink><SiteLink className="rounded-xl px-3 py-2 text-[13px] font-semibold transition hover:bg-white" href="https://weddingplannerfree.com/guides">Guides</SiteLink><SiteA data-testid="desktop-nav-planner" className="rounded-xl border border-charcoal/25 bg-white px-3 py-2 text-[13px] font-bold transition hover:bg-linen" href={PLANNER_ABSOLUTE}>Free wedding planner</SiteA>{products.slice(0, 4).map((item) => <SiteA key={item.href} className="rounded-xl px-3 py-2 text-[13px] font-semibold transition hover:bg-white" href={item.href}>{item.label.split(' — ')[0]}</SiteA>)}</nav>
        <div className="flex items-center gap-2"><SiteA href="https://weddingplannerfree.com/shop" className="hidden whitespace-nowrap rounded-2xl bg-charcoal px-4 py-3 text-sm font-bold text-linen shadow-sm md:inline-flex lg:hidden xl:inline-flex">Compare tools & prices</SiteA><button onClick={() => setOpen((value) => !value)} aria-expanded={open} aria-label="Toggle navigation" className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-charcoal/15 bg-white text-xl lg:hidden">{open ? '×' : '☰'}</button></div>
      </div>
      {open && <nav className="border-t border-charcoal/10 bg-white px-4 py-4 lg:hidden" aria-label="Mobile navigation"><div className="mx-auto grid max-w-3xl gap-2"><SiteA data-testid="mobile-nav-planner" onClick={() => setOpen(false)} className="rounded-xl bg-charcoal px-4 py-3 text-sm font-bold text-linen" href={PLANNER_ABSOLUTE}>Free wedding planner →</SiteA><SiteLink onClick={() => setOpen(false)} className="rounded-xl bg-linen px-4 py-3 text-sm font-bold" href={site.hub}>{site.label} Hub</SiteLink><SiteLink onClick={() => setOpen(false)} className="rounded-xl bg-linen px-4 py-3 text-sm font-bold" href="https://weddingplannerfree.com/guides">Guides</SiteLink><SiteLink onClick={() => setOpen(false)} className="rounded-xl bg-linen px-4 py-3 text-sm font-bold" href={site.product}>Look Inside the Paid Files</SiteLink>{products.map((item) => <SiteA onClick={() => setOpen(false)} key={item.href} className="rounded-xl bg-linen px-4 py-3 text-sm font-bold" href={item.href}>{item.label}</SiteA>)}</div></nav>}
    </header>
    <PlannerCtaProvider plannerAbsolute={siteHost !== 'weddingplannerfree.com'}><main className="mx-auto max-w-[1440px] px-4 py-6 md:px-6 md:py-6">{children}</main></PlannerCtaProvider>
    <footer className="no-print mt-20 bg-charcoal text-linen"><div className="mx-auto grid max-w-[1440px] gap-10 px-5 py-12 md:grid-cols-4 md:px-8"><div><p>{/* eslint-disable-next-line @next/next/no-img-element */}<img src="/brand/dream-wedding-logo-dark.svg" alt="Dream Wedding Builder" width={220} height={40} className="block h-10 w-auto" /></p><p className="mt-3 text-sm leading-6 text-linen/65">Planning guides, transparent product previews, and four paid execution tools.</p></div><div><p className="font-bold">Wedding planning tools</p><div className="mt-3 grid gap-2 text-sm text-linen/75">{products.map((item) => <SiteA key={item.href} href={item.href}>{item.label}</SiteA>)}</div></div><div><p className="font-bold">Resources</p><div className="mt-3 grid gap-2 text-sm text-linen/75"><SiteLink href={site.hub}>{site.label} Hub</SiteLink><SiteLink href="https://weddingplannerfree.com/guides">Guides</SiteLink><SiteA href="https://weddingplannerfree.com/questions">Wedding Planning Questions</SiteA><SiteLink href={site.product}>Look Inside the Paid Files</SiteLink><SiteA href={PLANNER_ABSOLUTE}>Free wedding planner</SiteA></div></div><div className="grid content-start gap-2 text-sm text-linen/75"><a href="mailto:info@weddingplannerfree.com">info@weddingplannerfree.com</a><SiteA data-testid="footer-fresh-link" href="https://weddingplannerfree.com/order/link">Already bought? Get your link again.</SiteA><SiteA href="https://weddingplannerfree.com/about">About Dream Wedding</SiteA><SiteA href="https://weddingplannerfree.com/editorial-policy">Editorial Policy</SiteA><SiteA href="https://weddingplannerfree.com/privacy">Privacy Policy</SiteA><SiteA href="https://weddingplannerfree.com/disclaimer">Disclaimer</SiteA><SiteA href="https://weddingplannerfree.com/terms">Terms of Use</SiteA><SiteA href="https://weddingplannerfree.com/refund-policy">Digital Product Refund Policy</SiteA></div></div>
      {/* The app, on every page of all four sites (task dw-store-buttons): the store
          badges link /go/<store>, and only listed stores render. Not on /app, which has its own. */}
      {showAppBand ? <div data-testid="footer-app" className="border-t border-linen/15"><div className="mx-auto flex max-w-[1440px] flex-col gap-4 px-5 py-8 md:flex-row md:items-center md:justify-between md:px-8"><div><p className="font-serif text-2xl leading-tight">The whole plan, on your phone</p><p className="mt-1 text-sm leading-6 text-linen/70">Your dated checklist, payments and wedding week in the Dream Wedding app. <SiteA href="https://weddingplannerfree.com/app" data-testid="footer-app-link" className="font-bold text-linen underline underline-offset-4">See what the app does ›</SiteA></p></div><StoreBadges testId="footer-store-badges" className="shrink-0" /></div><p className="mx-auto max-w-[1440px] px-5 pb-6 text-xs leading-5 text-linen/55 md:px-8">{storeTrademarkLine()}</p></div> : null}
      {/* Site directory. Derived from data/seo/route_ownership.json, which is the
          same file that produces the sitemap, so a page cannot be published to
          crawlers without also being linked from every page of its own host.
          Before this existed, five /amazon/ book companion pages and one planner
          landing page were in the sitemap with no inbound internal link at all -
          published, crawlable, and unable to receive or pass any authority. */}
      {directoryGroups.length > 0 && <div data-testid="site-directory" className="border-t border-linen/15"><div className="mx-auto max-w-[1440px] px-5 py-10 md:px-8"><p className="text-xs font-bold uppercase tracking-[.24em] text-linen/75">Everything on this site</p><div className="mt-6 grid gap-8 md:grid-cols-4">{directoryGroups.map((group) => <div key={group.group}><p className="text-sm font-bold text-linen/85">{group.group}</p><ul className="mt-3 grid gap-2 text-sm text-linen/65">{group.links.map((link) => <li key={link.href}><SiteA href={link.href} className="hover:text-linen hover:underline">{link.label}</SiteA></li>)}</ul></div>)}</div></div></div>}
    </footer>
  </div>;
}
