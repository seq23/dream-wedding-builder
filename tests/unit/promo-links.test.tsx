import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import Home from '@/app/page';
import PlannerPage from '@/app/free-wedding-planner/page';
import ZolaVsTheKnot from '@/app/zola-vs-the-knot/page';
import { promoCodeSlugs, COMPARED_SLUG } from '@/data/promo-code-pages';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, replace: () => {} }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/' }));

// The first promo pages were never crawled: each of these visited pages carries a body link to all of them,
// in the HTML the server sends (not only after a script runs).
describe('pages search engines already visit link to the promo pages', () => {
  it.each([['home', Home], ['free planner', PlannerPage], ['Zola vs The Knot', ZolaVsTheKnot]] as const)('%s', (_name, Page) => {
    const markup = renderToStaticMarkup(React.createElement(Page as React.ComponentType));
    const block = markup.match(/<section[^>]*data-testid="promo-links"[\s\S]*?<\/section>/)?.[0] ?? '';
    expect(promoCodeSlugs.length).toBe(10);
    for (const slug of [...promoCodeSlugs, COMPARED_SLUG]) expect(block, slug).toContain(`href="/${slug}"`);
  });
});

// It sat under step 1, inside the first phone screen, and competed with the planner (review of 349).
it('on the planner the promo box comes after the planner and its small print', () => {
  const markup = renderToStaticMarkup(React.createElement(PlannerPage as React.ComponentType));
  const small = markup.indexOf('data-testid="planner-disclaimer"');
  expect(small).toBeGreaterThan(markup.indexOf('data-testid="journey"'));
  expect(markup.indexOf('data-testid="promo-links"')).toBeGreaterThan(small);
});
