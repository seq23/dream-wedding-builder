import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import Home from '@/app/page';
import PlannerPage from '@/app/free-wedding-planner/page';
import ZolaVsTheKnot from '@/app/zola-vs-the-knot/page';
import { promoCodeSlugs } from '@/data/promo-code-pages';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, replace: () => {} }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/' }));

// The four promo pages were never crawled: each of these visited pages carries a body link to all four,
// in the HTML the server sends (not only after a script runs).
describe('pages search engines already visit link to the four promo pages', () => {
  it.each([['home', Home], ['free planner', PlannerPage], ['Zola vs The Knot', ZolaVsTheKnot]] as const)('%s', (_name, Page) => {
    const markup = renderToStaticMarkup(React.createElement(Page as React.ComponentType));
    const block = markup.match(/<section[^>]*data-testid="promo-links"[\s\S]*?<\/section>/)?.[0] ?? '';
    expect(promoCodeSlugs.length).toBe(4);
    for (const slug of promoCodeSlugs) expect(block, slug).toContain(`href="/${slug}"`);
  });
});
