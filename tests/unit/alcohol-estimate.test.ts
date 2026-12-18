import { describe, expect, it } from 'vitest';
import { alcoholEstimate } from '@/lib/alcohol-estimate';
import { plannerLandings } from '@/data/planner-landings';
import { documentTitle } from '@/lib/seo';
import { TITLE_MAX, DESC_MIN, DESC_MAX } from '@/lib/length-floor.mjs';

describe('alcohol estimate (The Knot rule of thumb)', () => {
  it('100 guests for 5 hours with a toast', () => {
    expect(alcoholEstimate(100, 5, true)).toEqual({ drinks: 500, wineBottles: 25, beers: 125, liquorBottles: 18, champagneBottles: 17 });
  });
  it('returns null for empty or impossible input', () => {
    expect(alcoholEstimate(0, 5)).toBeNull();
    expect(alcoholEstimate(100, 0)).toBeNull();
    expect(alcoholEstimate(NaN, 5)).toBeNull();
    expect(alcoholEstimate(100000, 5)).toBeNull();
  });
});

describe('the Phase 3 landing pages', () => {
  const slugs = ['day-of-coordinator', 'wedding-mc-script', 'wedding-alcohol-calculator', 'wedding-vendor-tipping-guide', 'wedding-contract-checklist', 'name-change-after-marriage'];
  const all = new Set(plannerLandings.map((l) => l.slug));
  for (const slug of slugs) {
    it(`${slug} exists, fits its title and description, and links to real pages`, () => {
      const landing = plannerLandings.find((l) => l.slug === slug)!;
      expect(landing).toBeTruthy();
      const title = documentTitle(landing.title, landing.host).absolute;
      expect(title.length, title).toBeLessThanOrEqual(TITLE_MAX);
      expect(title).not.toContain('\u2026');
      expect(landing.description.length).toBeGreaterThanOrEqual(DESC_MIN);
      expect(landing.description.length).toBeLessThanOrEqual(DESC_MAX);
      for (const related of landing.relatedSlugs) expect(all.has(related), related).toBe(true);
    });
  }
});
