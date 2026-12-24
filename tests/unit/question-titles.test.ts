import { describe, expect, it } from 'vitest';
import { documentTitle } from '@/lib/seo';
import { promoCodePages } from '@/data/promo-code-pages';

// A long title is cut at its own clause break. When that break is a question mark, the mark stays:
// "Zola promo code" reads as if we had a code, "Zola promo code?" is the question the page answers.
describe('a shortened question title keeps its question mark', () => {
  it.each([
    ['Zola promo code? Try a free wedding planner instead', 'Zola promo code? | Wedding Planner Free'],
    ['Aisle Planner promo code? A free wedding planner', 'Aisle Planner promo code? | Wedding Planner Free']
  ])('%s', (title, expected) => {
    expect(documentTitle(title).absolute).toBe(expected);
  });

  it('every promo page title still asks a question', () => {
    // The alternative page answers a different search, so it asks no promo-code question.
    const asked = promoCodePages.filter((page) => page.kind !== 'alternative');
    expect(asked.length).toBeGreaterThanOrEqual(4);
    for (const page of asked) expect(documentTitle(page.title).absolute, page.slug).toMatch(/promo code\?/);
  });
});
