import { JsonLd } from './JsonLd';
import { SiteLink } from '@/components/SiteLink';

type Item = { name: string; href: string; canonical: string };
// A person reads the brand as "Dream Wedding"; the structured data keeps the entity's own name (Brand note, 6 Nov 2026).
const shown = (name: string) => name === 'Dream Wedding Builder' ? 'Dream Wedding' : name;
export function Breadcrumbs({ items, jsonLd = true }: { items: Item[]; jsonLd?: boolean }) {
  return <>
    <nav aria-label="Breadcrumb" className="no-print text-sm text-midnight-muted">
      <ol className="flex flex-wrap items-center gap-2">{items.map((item, index) => <li key={item.canonical} className="flex items-center gap-2">{index > 0 && <span aria-hidden="true">/</span>}<SiteLink className="underline decoration-charcoal/20 underline-offset-4 hover:decoration-charcoal" href={item.href}>{shown(item.name)}</SiteLink></li>)}</ol>
    </nav>
    {jsonLd && <JsonLd data={{ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items.map((item, index) => ({ '@type': 'ListItem', position: index + 1, name: item.name, item: item.canonical })) }} />}
  </>;
}
