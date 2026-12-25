import { PLANNER_BUTTON_LABEL, askLine, askPlannerHref, askStoreLinks, askTerms, type AskPlace } from '@/lib/app-ask';
import type { PlannerSeed } from '@/lib/planner-seed';
import { SiteA } from '@/components/SiteLink';

// The page's ask (lib/app-ask.ts): one line on the topic, the free planner, then the app.
// Text links for the stores, so the official badges still appear once per page (the footer
// band), as Apple's badge rules ask.
export function AppStoreLinks({ place, className = '' }: { place: AskPlace; className?: string }) {
  const links = askStoreLinks(place);
  if (links.length === 0) return null;
  return <div data-testid={place === 'end' ? 'app-ask-end-stores' : undefined} className={`flex flex-col gap-3 sm:flex-row sm:flex-wrap ${className}`}>
    {links.map((link) => <a key={link.id} href={link.href} data-store={link.id} className="inline-flex min-h-12 items-center justify-center rounded-2xl border-[1.5px] border-midnight bg-white px-5 py-3 font-bold text-charcoal">{link.label}</a>)}
  </div>;
}

export function AppAsk({ host, path, place, seed, price }: { host: string; path: string; place: AskPlace; seed?: PlannerSeed; price?: boolean }) {
  return <aside data-testid={`app-ask-${place}`} className="no-print rounded-[12px] border-[1.5px] border-midnight/20 bg-blue-soft p-5 md:p-7">
    <p className="font-serif text-2xl leading-snug md:text-3xl">{askLine(path)}</p>
    <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
      <SiteA href={askPlannerHref(host, path, place, seed)} data-testid={`app-ask-${place}-planner`} className="inline-flex min-h-12 items-center justify-center rounded-2xl bg-blue px-6 py-3 font-bold text-white">{PLANNER_BUTTON_LABEL}</SiteA>
      <AppStoreLinks place={place} />
    </div>
    <p className="mt-3 text-sm leading-6 text-charcoal/75">{askTerms(price)}</p>
  </aside>;
}
