// Guard for Search Readiness d2 (2026-12-13): every process and comparison page
// flagged across the four Dream Wedding domains renders literal numbered steps
// (<ol> outside navigation), a semantic comparison <table>, and bullet lists (<ul>).
import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/headers', () => ({ headers: async () => new Headers({ host: 'weddingplannerfree.com' }) }));
vi.mock('next/navigation', () => ({
  notFound: () => { throw new Error('notFound'); },
  redirect: () => { throw new Error('redirect'); },
  usePathname: () => '/',
  useRouter: () => ({ push() {} }),
  useSearchParams: () => new URLSearchParams(),
}));

import { HubPage } from '@/components/seo/HubPage';
import { PlannerLandingPage } from '@/components/PlannerLandingPage';
import Guide from '@/app/guides/[slug]/page';
import { hubBySlug } from '@/lib/seo';
import { landingBySlug } from '@/data/planner-landings';

const stripNav = (html: string) => html.replace(/<nav\b[\s\S]*?<\/nav>/gi, '');

function assertStructuredContent(label: string, html: string) {
  const body = stripNav(html);
  expect(body, `${label} must render numbered steps (<ol>) in body content`).toMatch(/<ol\b[^>]*>[\s\S]*?<li\b/i);
  expect(body, `${label} must render a semantic comparison <table>`).toMatch(/<table\b[^>]*>[\s\S]*?<th\b[\s\S]*?<td\b/i);
  expect(body, `${label} must render bullet lists (<ul>)`).toMatch(/<ul\b[^>]*>[\s\S]*?<li\b/i);
}

describe('d2 structured steps, tables, and lists on Dream Wedding pages', () => {
  it('renders numbered steps, comparison tables, and lists on both flagged question pages', () => {
    for (const slug of ['outdoor-wedding-checklist-pdf', 'wedding-coordinator-checklist-pdf']) {
      const html = fs.readFileSync(path.join(process.cwd(), 'public/questions', `${slug}.html`), 'utf8');
      assertStructuredContent(`/questions/${slug}`, html);
    }
  });

  it('renders numbered steps, a comparison table, and lists on /backyard-wedding-planning', () => {
    const landing = landingBySlug('backyard-wedding-planning');
    expect(landing).toBeTruthy();
    const html = renderToStaticMarkup(<PlannerLandingPage landing={landing!} />);
    assertStructuredContent('/backyard-wedding-planning', html);
  });

  it('renders numbered steps, comparison tables, and lists on the flagged budget guides', async () => {
    for (const slug of ['wedding-budget-template', 'wedding-budget-calculator']) {
      const html = renderToStaticMarkup(await Guide({ params: Promise.resolve({ slug }) }));
      assertStructuredContent(`/guides/${slug}`, html);
    }
  });

  it('renders numbered steps, working-view tables, and lists on the flagged seating and timeline hubs', () => {
    for (const slug of ['wedding-seating-chart', 'wedding-timeline-template']) {
      const html = renderToStaticMarkup(<HubPage slug={slug} page={hubBySlug(slug)} />);
      assertStructuredContent(`/${slug}`, html);
    }
  });
});
