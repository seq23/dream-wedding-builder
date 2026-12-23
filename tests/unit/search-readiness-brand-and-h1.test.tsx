import { readFileSync } from 'node:fs';
// Guard for a Search Readiness Checklist failure found on 26 Oct 2026.
//
// b3 (one H1): /free-wedding-planner shipped two <h1> elements, because
// BuilderEmailGate drew its own <h1> over a page that keeps rendering its own.
// aria-hidden and inert hide the covered page from assistive tech but not from a
// crawler, so both headings were in the markup.
//
// The f6/b10 brand checks (every title names its site) moved to the rendered
// check that already reads every sitemap URL: validate:rendered-seo.
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import ownership from '@/data/seo/route_ownership.json';
import PlannerPage from '@/app/free-wedding-planner/page';
import { metadata as plannerMetadata } from '@/app/free-wedding-planner/layout';
import { hubBySlug } from '@/lib/seo';
import NigerianPage, { metadata as nigerianMetadata } from '@/app/nigerian-traditional-and-white-wedding/page';
import { HOSTS } from './helpers/site-homes';

describe('one H1 per page (checklist b3)', () => {
  const countH1 = (html: string) => (html.match(/<h1[\s>]/g) ?? []).length;

  // 10 Nov 2026: the email wall is gone. The planner renders for everyone, so the
  // server HTML is the planner itself, with its one h1 and the date field, and no
  // email form in front of it.
  it('the planner renders its one h1, the way straight to the dated plan, and no email wall', () => {
    const html = renderToStaticMarkup(<PlannerPage />);
    expect(html).toContain('>Free wedding planner, no account needed</h1>');
    expect(html).toContain('What should your wedding feel like?');
    expect(plannerMetadata.title).toEqual({ absolute: 'Free wedding planner, no account | Wedding Planner Free' });
    expect(plannerMetadata.description).toContain('with no account and no email');
    expect(countH1(html)).toBe(1);
    // A new bride sees the journey only (approved sample); the date is one tap away.
    expect(html).toContain('data-testid="journey-skip"');
    expect(html).toContain('href="#your-date"');
    expect(html).not.toContain('data-testid="wedding-date"');
    expect(html).not.toContain('data-testid="builder-email-gate"');
    expect(html).not.toContain('type="email"');
  });

  for (const host of HOSTS) {
    const cfg = (ownership.hosts as Record<string, { root_action: string; root_target: string }>)[host];
    if (cfg.root_action === 'render') continue;
    it(`${host} hub page declares exactly one h1 in its data`, () => {
      expect(hubBySlug(cfg.root_target.replace(/^\//, '')).h1.trim().length).toBeGreaterThan(0);
    });
  }
});

// 23 Dec 2026: the planner opens for everyone, so no page may say it asks for an email to open.
describe('no page says the free planner needs an email to open', () => {
  it('hub pages', () => {
    const text = readFileSync('data/seo/hub_pages.json', 'utf8');
    expect(text).not.toMatch(/email address to open|opens with an email|Free with an email/);
    expect(text).toContain('no account and no email to open');
  });
});

// 23 Dec 2026: the Nigerian page says "checklist" and has one numbered list for each day.
describe('the Nigerian two-day page is a checklist', () => {
  it('title, one h1 and a numbered list for each day', () => {
    const html = renderToStaticMarkup(<NigerianPage />);
    expect(html).toContain('>Nigerian traditional and white wedding checklist: one plan for both days</h1>');
    expect(nigerianMetadata.title).toEqual({ absolute: 'Nigerian wedding checklist, both days | Wedding Planner Free' });
    expect(html.match(/data-testid="day-checklist"/g)).toHaveLength(2);
    expect(html).toMatch(/Traditional wedding day, step by step[\s\S]*?<ol[\s\S]*?White wedding day, step by step[\s\S]*?<ol/);
  });
});
