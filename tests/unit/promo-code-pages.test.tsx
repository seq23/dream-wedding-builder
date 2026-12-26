// The "<rival> promo code" and "<rival> alternative" pages (panels 19 and 22 Dec 2026). Each test names the failure it catches.
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/headers', () => ({ headers: async () => new Headers({ host: 'weddingplannerfree.com' }) }));
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('notFound'); }, usePathname: () => '/', useRouter: () => ({ push() {} }), useSearchParams: () => new URLSearchParams() }));

import { PromoCodePage } from '@/components/PromoCodePage';
import { promoCodePages, disclosureLine, APP_FULL_PLAN, agedRivalClaims, brokenRivalClaims, warnAgedRivalClaims, readDateMs } from '@/data/promo-code-pages';
import { FULL_PLAN_PRICE_USD } from '@/lib/app-price';
import { productById } from '@/lib/products';
import { labelFor } from '@/lib/site-directory';
import { documentTitle } from '@/lib/seo';
import ownership from '@/data/seo/route_ownership.json';
import ledger from '@/data/seo/lastmod_ledger.json';

const html = (slug: string) => renderToStaticMarkup(<PromoCodePage page={promoCodePages.find((p) => p.slug === slug)!} />);
// Visible text: a small scanner (no tag-stripping regex): drops <script> bodies and every tag, decodes the apostrophe.
function text(markup: string): string {
  let out = '';
  let i = 0;
  while (i < markup.length) {
    if (markup[i] !== '<') { out += markup[i++]; continue; }
    const close = markup.indexOf('>', i);
    const tag = markup.slice(i + 1, close < 0 ? undefined : close).toLowerCase();
    if (tag.startsWith('script')) { const end = markup.toLowerCase().indexOf('</script', i); i = end < 0 ? markup.length : markup.indexOf('>', end) + 1; }
    else i = close < 0 ? markup.length : close + 1;
    out += ' ';
  }
  return out.split('&#x27;').join('’').split('&#39;').join('’').replace(/\s+/g, ' ');
}
const jsonLd = (markup: string) => [...markup.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].flatMap((m) => { const v = JSON.parse(m[1]); return Array.isArray(v) ? v : [v]; });
const FIRST_FOUR = ['the-knot-promo-code', 'zola-promo-code', 'joy-wedding-promo-code', 'aisle-planner-promo-code'];
// The four added from the 22 Dec 2026 panel: these also say where we looked and what $9.99 once adds.
const ADDED = ['appy-couple-promo-code', 'planning-wedding-promo-code', 'weddingwire-promo-code', 'the-knot-alternative'];
const SLUGS = [...FIRST_FOUR, ...ADDED];
const LOOKED = ['the-knot-promo-code', 'appy-couple-promo-code', 'planning-wedding-promo-code', 'weddingwire-promo-code'];
// These two answer the search with the two App Store privacy labels (The Knot 23 Dec, WeddingWire 24 Dec 2026).
const LABELS = ['the-knot-promo-code', 'weddingwire-promo-code'];
// The panel's table (22 Dec 2026), with the rival facts of the last three read again on 24 Dec.
const ZERO = { h1: 'Skip the code: $0 and 60 seconds to your dated wedding plan.', first: 'No account, and no email needed to see it.' };
const PANEL: Record<string, { h1: string; first: string }> = {
  'the-knot-promo-code': { h1: 'The Knot’s app lists 3 kinds of data used to track you. Ours lists 0.', first: 'From each app’s App Store privacy label, read 23 Dec 2026. Your plan is $0, no account.' },
  'zola-promo-code': ZERO,
  'joy-wedding-promo-code': { h1: 'Skip the code: 0 accounts, 60 seconds, one dated wedding plan.', first: 'Joy’s planning tools are free too. Ours starts without signing up.' },
  'aisle-planner-promo-code': { h1: 'Aisle Planner starts at $54.99 a month. For couples, this plan is $0.', first: 'It is built for professionals; this is for the two of you.' },
  'appy-couple-promo-code': { h1: 'Your wedding plan is $0 here. Appy Couple is $99 a year.', first: 'Free, no account, no email. Appy Couple publishes no code we could find.' },
  'planning-wedding-promo-code': { h1: 'Full plan $9.99 once. planning.wedding premium: $29.', first: 'Free, no account, no email. planning.wedding publishes no code we could find.' },
  'weddingwire-promo-code': { h1: 'WeddingWire’s app lists 5 kinds of data used to track you. Ours lists 0.', first: 'Your dated plan is $0: no code, no account, no email.' },
  'the-knot-alternative': { h1: 'The Knot alternative: $0 and 60 seconds to your dated plan.', first: 'Your dated wedding plan, free with no account; an optional full plan is $9.99 once. Need RSVPs or a website too? See which to pick below.' }
};

describe('promo-code pages', () => {
  it('has exactly the eight panel pages', () => {
    expect(promoCodePages.map((p) => p.slug).sort()).toEqual([...SLUGS].sort());
  });

  it.each(SLUGS)('%s: the H1 is the panel headline, once', (slug) => {
    const markup = html(slug);
    expect((markup.match(/<h1[ >]/g) ?? []).length).toBe(1);
    expect(text(markup.match(/<h1[\s\S]*?<\/h1>/)![0]).trim()).toBe(PANEL[slug].h1);
    expect(jsonLd(markup).find((n) => n['@type'] === 'Article').headline).toBe(PANEL[slug].h1);
  });

  it.each(SLUGS)('%s: the small disclosure sits in the first screen, before any rival fact or later section', (slug) => {
    const markup = html(slug);
    const rival = promoCodePages.find((p) => p.slug === slug)!.rival;
    const disclosure = markup.indexOf('data-testid="promo-disclosure"');
    expect(disclosure).toBeGreaterThan(-1);
    expect(text(markup.slice(disclosure, disclosure + 400))).toContain(disclosureLine(rival));
    expect(disclosure).toBeLessThan(markup.indexOf('data-testid="promo-discounts"'));
    expect(markup.indexOf('data-testid="promo-first-screen"')).toBeLessThan(disclosure);
    // the disclosure is inside the first-screen header, not after it
    const header = markup.slice(markup.indexOf('data-testid="promo-first-screen"'), markup.indexOf('</header>'));
    expect(header).toContain('data-testid="promo-disclosure"');
    expect(header).toContain('data-testid="promo-planner-link"');
    expect(header).toContain('data-testid="promo-store-badges"');
  });

  it.each(SLUGS)('%s: the first line is the panel line, and the email ask for printing stays on the page', (slug) => {
    const markup = html(slug);
    expect(text(markup.match(/<p [^>]*data-testid="promo-first-line"[\s\S]*?<\/p>/)![0]).trim()).toBe(PANEL[slug].first);
    expect(text(markup)).toContain('Printing asks for your email once.');
  });

  it('a rival number in a headline shows its source and read date on the first screen', () => {
    const markup = html('aisle-planner-promo-code');
    const header = markup.slice(markup.indexOf('data-testid="promo-first-screen"'), markup.indexOf('</header>'));
    expect(header).toContain('href="https://www.aisleplanner.com/pricing"');
    expect(text(header)).toContain('read 22 Dec 2026');
    expect(promoCodePages.find((p) => p.slug === 'aisle-planner-promo-code')!.headlineFact!.text).toContain('$54.99');
  });

  it.each(SLUGS.filter((slug) => !LABELS.includes(slug)))('%s: says nothing about a rival tracking its users', (slug) => {
    expect(text(html(slug))).not.toMatch(/track(s|ed|ing)?\b|sells? your data|spam/i);
  });

  it.each(LABELS)('%s: talks about tracking only as the two App Store labels say it, linked and dated on the first screen', (slug) => {
    const knot = promoCodePages.find((p) => p.slug === slug)!;
    const [theirs, ours] = knot.labelSources!;
    const header = html(knot.slug).split('</header>')[0];
    for (const label of [theirs, ours]) expect(header).toContain(`href="${label.sourceUrl}"`);
    expect(text(header)).toContain(`Privacy labels, read ${theirs.read}`);
    // the number in the H1 is the number of kinds the quoted label names
    const kinds = theirs.text.match(/Data Used to Track You”: (.+?)\. The label/)![1].match(/“[^”]+”/g)!;
    expect(knot.headline).toContain(`lists ${kinds.length} kinds`);
    let rest = text(html(knot.slug));
    for (const said of [knot.headline, theirs.text, ours.text]) rest = rest.split(said).join(' ');
    expect(rest).not.toMatch(/track(s|ed|ing)?\b|sells? your data|spam|spies|spying/i);
  });

  it.each(FIRST_FOUR)('%s: never sets our price beside theirs', (slug) => {
    expect(text(html(slug))).not.toContain('$9.99');
  });

  it.each(SLUGS)('%s: the button lands on the date step of the free planner, not on the quiz', (slug) => {
    const link = html(slug).match(/<a [^>]*data-testid="promo-planner-link"[^>]*>/)![0];
    expect(link).toMatch(/href="[^"]*\/free-wedding-planner#your-date"/);
  });

  it('a rival claim with no https source, or an unreadable or future date, fails', () => {
    const day = Date.UTC(2026, 11, 25);
    expect(brokenRivalClaims(day)).toEqual([]);
    expect(brokenRivalClaims(Date.now())).toEqual([]);
    expect(Number.isNaN(readDateMs('last week'))).toBe(true);
    const zola = promoCodePages[1];
    const fact = (change: object) => [{ ...zola, rivalFacts: [{ ...zola.rivalFacts[0], ...change }] }];
    for (const change of [{ read: 'last week' }, { read: '26 Dec 2026' }, { sourceUrl: '' }, { sourceUrl: 'http://zola.com' }, { sourceUrl: undefined }]) {
      expect(brokenRivalClaims(day, fact(change)), JSON.stringify(change)).toHaveLength(1);
    }
    const search = { ...zola, rivalFacts: [], codeSearch: { read: 'last week', looked: [] } };
    expect(brokenRivalClaims(day, [search])).toEqual(['zola-promo-code: where we looked for a code']);
    const table = { ...zola, rivalFacts: [], comparison: { read: '23 Dec 2026', sourceLabel: 'x', sourceUrl: '', rows: [] } };
    expect(brokenRivalClaims(day, [table])).toEqual(['zola-promo-code: side-by-side table']);
  });

  it('an old rival claim warns with its page and date, and never fails for age alone', () => {
    const read = Date.UTC(2026, 11, 19);
    const days = (n: number) => read + n * 86_400_000;
    const zola = [promoCodePages[1]];
    expect(agedRivalClaims(days(7), zola)).toEqual([]);
    expect(agedRivalClaims(days(8), zola)[0]).toMatch(/^zola-promo-code: ".+" was read 19 Dec 2026, 8 days ago\./);
    // A code-search row with its own date is checked like any other claim.
    const row = { ...promoCodePages[1], rivalFacts: [], codeSearch: { read: '23 Dec 2026', looked: [{ label: 'a place', saw: 'x', read: '19 Dec 2026' }] } };
    expect(agedRivalClaims(days(8), [row])).toEqual([expect.stringContaining('"a place" was read 19 Dec 2026')]);
    expect(brokenRivalClaims(days(400))).toEqual([]);
    const printed: string[] = [];
    warnAgedRivalClaims(days(400), (line) => printed.push(line));
    for (const slug of SLUGS) expect(printed.join('\n')).toContain(`::warning title=Rival fact due a re-read::${slug}: `);
    for (const what of ['where we looked for a code', 'side-by-side table']) expect(printed.join('\n')).toContain(what);
    // The real run: what is due today shows up in the CI log.
    warnAgedRivalClaims(Date.now());
  });

  it('the rendered rival facts show their source link and read date', () => {
    for (const page of promoCodePages) for (const fact of page.rivalFacts) {
      const markup = html(page.slug);
      expect(markup).toContain(`href="${fact.sourceUrl}"`);
      expect(text(markup)).toContain(`read ${fact.read}`);
    }
  });

  it('The Knot page’s list of facts is what the two App Store listings showed', () => {
    const knot = promoCodePages.find((p) => p.slug === 'the-knot-promo-code')!;
    const theirs = 'https://apps.apple.com/us/app/id457941553';
    expect(knot.rivalFacts.map((f) => f.sourceUrl)).toEqual([theirs, theirs, 'https://apps.apple.com/us/app/id6834891267']);
    expect(knot.rivalFacts[0].text).not.toMatch(/\$\d/);
  });

  it('WeddingWire’s list opens with its own label, closes with ours, and prints no plan price', () => {
    const page = promoCodePages.find((p) => p.slug === 'weddingwire-promo-code')!;
    const theirs = 'https://apps.apple.com/us/app/id316565575';
    expect(page.rivalFacts.map((f) => f.sourceUrl)).toEqual([theirs, theirs, 'https://www.weddingwire.com/', 'https://www.weddingwire.com/promotions', 'https://apps.apple.com/us/app/id6834891267']);
    for (const fact of page.rivalFacts) { expect(fact.read).toBe('24 Dec 2026'); expect(fact.text).not.toMatch(/\$\d/); }
  });

  // The only codes any page may print: quoted from the rival's own page on 23 Dec 2026.
  const QUOTED: Record<string, string> = { 'zola-promo-code': 'TINSEL50', 'the-knot-promo-code': 'CYBER50' };

  it('a quoted rival code always carries the day we saw it and "not tested by us"', () => {
    for (const [slug, code] of Object.entries(QUOTED)) {
      const page = promoCodePages.find((p) => p.slug === slug)!;
      const said = [...page.rivalFacts.map((f) => f.text), ...page.faqs.map((f) => f.answer), ...(page.codeSearch?.looked.map((p) => p.saw) ?? [])].filter((line) => line.includes(code));
      expect(said.length, slug).toBeGreaterThan(1);
      for (const line of said) {
        expect(line).toContain('23 Dec 2026');
        expect(line).toContain('not tested by us');
      }
    }
    for (const line of [promoCodePages[1].rivalFacts[0].text, promoCodePages[1].faqs[0].answer]) expect(line).toContain('holiday cards only');
  });

  it('a Joy banner we no longer saw is told as what we saw on each day', () => {
    const banner = promoCodePages.find((p) => p.slug === 'joy-wedding-promo-code')!.rivalFacts[0];
    expect(banner.text).toMatch(/^On 19 Dec 2026 we saw .+25% off.+On 23 Dec 2026 we saw no percentage-off banner there\.$/);
    expect(banner.read).toBe('23 Dec 2026');
    expect(text(html('joy-wedding-promo-code'))).not.toContain('banner reads');
  });

  it.each(SLUGS)('%s: no Coupon schema, offers only for our own planner ($0) and PDF (catalog price), no code but a quoted one', (slug) => {
    const markup = html(slug);
    const nodes = jsonLd(markup);
    expect(JSON.stringify(nodes)).not.toMatch(/Coupon|DiscountOffer|promoCode|discountCode/i);
    const offers = nodes.filter((n) => n['@type'] === 'Product');
    expect(offers.map((n) => n.offers.price)).toEqual(['0', String(productById('checklist-pdf')!.price)]);
    // no coupon-looking token ("SAVE20", "CODE: XYZ") anywhere a person reads
    const seen = text(markup);
    expect([...new Set(seen.match(/\b[A-Z]{3,}[0-9]{2,}\b/g) ?? [])]).toEqual(QUOTED[slug] ? [QUOTED[slug]] : []);
    expect(seen).not.toMatch(/\bcode:\s*[A-Z0-9]{4,}/);
  });

  it.each(SLUGS)('%s: the PDF price on the page is the catalog price', (slug) => {
    const pdf = productById('checklist-pdf')!;
    const t = text(html(slug));
    expect(t).toContain(`${pdf.name}, $${pdf.price}`);
    expect(html(slug)).toContain(`href="${pdf.route}"`);
  });

  it.each(SLUGS)('%s: never offers invitations, a registry or a website as ours, and never says live or available now', (slug) => {
    const t = text(html(slug));
    expect(t).toContain(slug === 'the-knot-alternative' ? 'We don’t do invitations, a registry or a wedding website' : 'We don’t sell invitations, a registry or a wedding website');
    expect(t).not.toMatch(/available now|\blive now\b|\bnow live\b/i);
    expect(t).not.toMatch(/we (offer|sell|have) (an? )?(invitations|registry|wedding website)(?!,)/i);
  });

  it('Aisle Planner says its paid plans are for wedding pros; the others do not borrow that line', () => {
    expect(text(html('aisle-planner-promo-code'))).toContain('paid plans are for wedding pros');
    expect(text(html('zola-promo-code'))).not.toContain('paid plans are for wedding pros');
  });

  it('the full-plan price and lines on the page are the app’s own, with partner sharing off', () => {
    const app = (file: string) => readFileSync(`apps/mobile/src/${file}`, 'utf8');
    expect(APP_FULL_PLAN.priceUsd).toBe(FULL_PLAN_PRICE_USD); // the app's one price constant (lib/app-price.ts)
    expect(app('billing/offers.ts')).toContain('dw_full_plan: { priceUsd: FULL_PLAN_PRICE_USD,');
    const list = app('sharingSwitch.ts').split('\n').find((line) => line.trim().startsWith('const lines = ['))!;
    expect(list.split("'").filter((_, i) => i % 2 === 1)).toEqual(APP_FULL_PLAN.adds);
  });

  it.each(ADDED)('%s: what $9.99 adds is the app’s own price and paywall list, with no partner sharing', (slug) => {
    const block = html(slug).match(/<section[^>]*data-testid="promo-plans"[\s\S]*?<\/section>/)![0];
    const t = text(block);
    expect(t).toContain(`The full plan is $${APP_FULL_PLAN.priceUsd}`);
    expect(t).toContain('once for one wedding, bought in the app, with no subscription');
    expect([...block.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => text(m[1]).trim())).toEqual(APP_FULL_PLAN.adds);
    expect(t).toContain('full plan has no seating chart, guest website or RSVPs');
    expect(text(html(slug))).not.toMatch(/partner|second phone|shar(e|ing)/i);
    expect(block).toMatch(/data-testid="promo-planner-link-bottom"[^>]*href="[^"]*\/free-wedding-planner#your-date"|href="[^"]*\/free-wedding-planner#your-date"[^>]*data-testid="promo-planner-link-bottom"/);
  });

  it.each(LOOKED)('%s: says where we looked for a code, dated, and what each place showed', (slug) => {
    const page = promoCodePages.find((p) => p.slug === slug)!;
    const t = text(html(slug).match(/<section[^>]*data-testid="promo-looked"[\s\S]*?<\/section>/)![0]);
    expect(t).toContain(slug === 'the-knot-promo-code' ? 'Read 22 Dec 2026' : 'Read 24 Dec 2026');
    expect(page.codeSearch!.looked.length).toBeGreaterThan(1);
    for (const place of page.codeSearch!.looked) expect(t).toContain(place.saw);
    for (const place of page.codeSearch!.looked) if (place.url) expect(html(slug)).toContain(`href="${place.url}"`);
  });

  it.each(['appy-couple-promo-code', 'planning-wedding-promo-code'])('%s: never says there is no code, only that the company publishes none', (slug) => {
    const page = promoCodePages.find((p) => p.slug === slug)!;
    for (const line of [page.firstLine, page.description]) {
      expect(line).toContain(`${page.rival} publishes`);
      expect(line).not.toMatch(/found no|no public/i);
    }
  });

  it('planning.wedding’s page says what the $29 buys, sourced and dated', () => {
    const t = text(html('planning-wedding-promo-code'));
    expect(t).toContain('the $29 premium adds unlimited tables, chairs and charts');
  });

  it('the WeddingWire page links the deals page and says we saw no code there', () => {
    expect(html('weddingwire-promo-code')).toContain('href="https://www.weddingwire.com/promotions"');
    expect(text(html('weddingwire-promo-code'))).toContain('We saw no promo code on it.');
  });

  it('the alternative page compares side by side, sourced and dated, and drops the code question', () => {
    const markup = html('the-knot-alternative');
    expect(markup).not.toContain('data-testid="promo-looked"');
    const block = markup.match(/<section[^>]*data-testid="promo-compare"[\s\S]*?<\/section>/)![0];
    expect(block).toContain('href="https://apps.apple.com/us/app/id457941553"');
    expect(text(block)).toContain('read 25 Dec 2026');
    const rows = [...block.matchAll(/<tr[^>]*><th scope="row"[^>]*>([\s\S]*?)<\/th><td[^>]*>([\s\S]*?)<\/td><td[^>]*>([\s\S]*?)<\/td><\/tr>/g)].map((m) => m.slice(1).map((cell) => text(cell).trim()));
    const ours = Object.fromEntries(rows.map(([what, , mine]) => [what, mine]));
    // What our app does not do is said, in the same table as what theirs does.
    for (const what of ['Digital invitations', 'Registry', 'Wedding website', 'Finding vendors']) expect(ours[what], what).toBe('No');
    expect(ours['Guest list and RSVPs']).toContain('no RSVPs');
    expect(ours['Seating chart']).toBe('Not in the full plan');
    expect(ours.Price).toContain(`$${APP_FULL_PLAN.priceUsd} once`);
  });

  it('the two The Knot pages link each other in words that read', () => {
    const related = (slug: string) => text(html(slug).match(/<a [^>]*data-testid="promo-related"[^>]*>([\s\S]*?)<\/a>/)![1]).trim();
    expect(related('the-knot-promo-code')).toBe('The Knot alternative: our free planner');
    expect(related('the-knot-alternative')).toBe('The Knot promo code: what we found');
  });

  it.each(SLUGS)('%s: on the first screen the button and the not-affiliated line come before the price source and note', (slug) => {
    const header = html(slug).split('</header>')[0];
    const at = (testId: string) => header.indexOf(`data-testid="${testId}"`);
    expect(at('promo-planner-link')).toBeGreaterThan(at('promo-first-line'));
    expect(at('promo-disclosure')).toBeGreaterThan(at('promo-planner-link'));
    for (const later of ['promo-headline-source', 'promo-first-note']) if (at(later) > -1) expect(at(later), later).toBeGreaterThan(at('promo-disclosure'));
  });

  it('The Knot’s promo code article is told as it loaded on 23 Dec, and no page still says it refused us', () => {
    const article = promoCodePages.find((p) => p.slug === 'the-knot-promo-code')!.codeSearch!.looked.find((p) => p.url?.includes('theknot.com/content'))!;
    expect(article.saw).toMatch(/partner brands.+CYBER50, had ended on 1 Dec 2026/);
    expect(article.read).toBe('23 Dec 2026');
    expect(text(html('the-knot-promo-code'))).toContain('unless a line names another day');
    expect(text(html('zola-promo-code'))).not.toContain('unless a line names another day');
    for (const slug of SLUGS) expect(text(html(slug)), slug).not.toMatch(/403|refused our request|haven’t read its current offers/);
  });

  it('a rival price in a headline is the price in the dated fact shown under it', () => {
    for (const [slug, price] of [['appy-couple-promo-code', '$99'], ['planning-wedding-promo-code', '$29']]) {
      const page = promoCodePages.find((p) => p.slug === slug)!;
      expect(page.headline).toContain(price);
      expect(page.headlineFact!.text).toContain(price);
      const header = html(slug).split('</header>')[0];
      expect(header).toContain(`href="${page.headlineFact!.sourceUrl}"`);
      expect(text(header)).toContain('read 24 Dec 2026');
    }
    expect(promoCodePages.find((p) => p.slug === 'planning-wedding-promo-code')!.headline).toContain(`$${APP_FULL_PLAN.priceUsd} once`);
  });

  it('a headline that compares prices says on the first screen what the rival’s price buys', () => {
    expect(text(html('appy-couple-promo-code').split('</header>')[0])).toContain('Their $99 is a website, app and invites package.');
    expect(text(html('planning-wedding-promo-code').split('</header>')[0])).toContain('Their $29, also one-time, adds unlimited seating charts.');
    expect(text(html('the-knot-alternative'))).toContain('The Knot does more with guests and invitations.');
  });

  it('the three new pages open with our offer, never with a caveat or what we lack', () => {
    for (const slug of ['appy-couple-promo-code', 'planning-wedding-promo-code', 'weddingwire-promo-code']) {
      const page = promoCodePages.find((p) => p.slug === slug)!;
      for (const opening of [page.headline, page.firstLine, page.description]) {
        expect(opening, slug).not.toMatch(/^(We don’t|No |We found no)|ours does not/);
        expect(opening.startsWith(`${page.rival} publishes no`), slug).toBe(false);
      }
    }
  });

  it('a heading promises discounts only where the list holds one', () => {
    const heading = (slug: string) => text(html(slug).match(/<section[^>]*data-testid="promo-discounts"[\s\S]*?<\/h2>/)![0]).trim();
    expect(heading('zola-promo-code')).toBe('What did we read on Zola’s own pages?');
    expect(heading('the-knot-promo-code')).toBe('What did we read in the App Store listings?');
    expect(heading('joy-wedding-promo-code')).toBe('What did we read on Joy’s own pages?');
    expect(text(html('joy-wedding-promo-code'))).not.toContain('own discounts are');
    expect(text(html('joy-wedding-promo-code'))).toContain('20% Registry Completion Discount');
    expect(promoCodePages.find((p) => p.slug === 'joy-wedding-promo-code')!.title).toContain('Joy wedding promo code');
  });

  it('no page prints a doubled word where a rival name starts with The', () => {
    for (const slug of SLUGS) expect(text(html(slug)), slug).not.toMatch(/\bthe the\b/i);
    expect(text(html('the-knot-alternative'))).toContain('The column for The Knot is from');
  });

  it('The Knot alternative dates and links Zola, Joy and WeddingWire, and says which to pick', () => {
    const markup = html('the-knot-alternative');
    const block = (id: string) => markup.match(new RegExp(`<section[^>]*data-testid="${id}"[\\s\\S]*?</section>`))![0];
    const rows = [...block('promo-others').matchAll(/<tr[^>]*data-testid="promo-other-row"[\s\S]*?<\/tr>/g)].map((m) => m[0]);
    expect(rows.map((row) => text(row).trim().split(' ')[0])).toEqual(['Zola', 'Joy', 'WeddingWire']);
    for (const row of rows) {
      expect(row).toContain('href="https://');
      expect(text(row)).toContain('Read 25 Dec 2026');
    }
    // Each want gets one pick, rivals included; what our planner does not keep is said beside the guest-list steps.
    const pick = text(block('promo-pick'));
    for (const words of ['Joy or Zola', 'WeddingWire', 'Keep it for the list', 'Dream Wedding', 'spreadsheet']) expect(pick).toContain(words);
    const move = block('promo-guest-move');
    expect((move.match(/href="https:\/\//g) ?? []).length).toBe(2);
    expect(text(move)).toContain('count the names before you change or close anything');
    expect(text(move)).toContain('planner keeps a guest count only');
  });

  it('a new tool row or guest-list step with no https source or a future date fails', () => {
    const day = Date.UTC(2026, 11, 25);
    const knot = promoCodePages.find((p) => p.slug === 'the-knot-alternative')!;
    const [tool] = knot.others!;
    const [step] = knot.guestMove!.facts;
    const bare = { ...knot, rivalFacts: [], comparison: undefined };
    for (const change of [{ sources: [] }, { sources: [{ label: 'x', url: 'http://zola.com' }] }, { read: '26 Dec 2026' }]) {
      expect(brokenRivalClaims(day, [{ ...bare, guestMove: undefined, others: [{ ...tool, ...change }] }]).length, JSON.stringify(change)).toBeGreaterThan(0);
    }
    for (const change of [{ sourceUrl: '' }, { read: '26 Dec 2026' }]) {
      expect(brokenRivalClaims(day, [{ ...bare, others: undefined, guestMove: { before: '', after: '', facts: [{ ...step, ...change }] } }]), JSON.stringify(change)).toHaveLength(1);
    }
  });

  it('the Updated date is never older than the newest read a page quotes', () => {
    const paths = (ledger as { paths: Record<string, { lastmod: string }> }).paths;
    for (const page of promoCodePages) {
      const reads = [...page.rivalFacts.map((f) => f.read), ...(page.comparison ? [page.comparison.read] : []), ...(page.others ?? []).map((o) => o.read), ...(page.guestMove?.facts.map((f) => f.read) ?? []), ...(page.codeSearch?.looked.flatMap((r) => (r.read ? [r.read] : [])) ?? [])];
      const newestRead = new Date(Math.max(...reads.map((r) => readDateMs(r)!))).toISOString().slice(0, 10);
      expect(paths[`/${page.slug}`].lastmod >= newestRead, `${page.slug}: Updated ${paths[`/${page.slug}`].lastmod}, quotes a ${newestRead} read`).toBe(true);
    }
  });

  it('no two pages answer the same search, and the two The Knot pages link to each other', () => {
    const searches = promoCodePages.map((p) => `${p.rival}/${p.kind ?? 'promo code'}`);
    expect(new Set(searches).size).toBe(searches.length);
    expect(new Set(promoCodePages.map((p) => p.title)).size).toBe(promoCodePages.length);
    expect(html('the-knot-alternative')).toMatch(/href="[^"]*\/the-knot-promo-code"/);
    expect(html('the-knot-promo-code')).toMatch(/href="[^"]*\/the-knot-alternative"/);
  });

  it('title and description stay inside the lengths seoMetadata accepts', () => {
    for (const page of promoCodePages) {
      expect(documentTitle(page.title).absolute.length, page.slug).toBeGreaterThanOrEqual(30);
      expect(documentTitle(page.title).absolute.length, page.slug).toBeLessThanOrEqual(65);
      expect(page.description.length, page.slug).toBeGreaterThanOrEqual(120);
      expect(page.description.length, page.slug).toBeLessThanOrEqual(160);
      expect(documentTitle(page.title).absolute.toLowerCase()).toContain(page.rival.toLowerCase());
    }
  });

  it('every page is in the sitemap source, the lastmod ledger and the footer directory', () => {
    const owned = new Set((ownership as { routes: { path: string; indexable: boolean }[] }).routes.filter((r) => r.indexable).map((r) => r.path));
    const paths = (ledger as { paths: Record<string, { source: string }> }).paths;
    for (const slug of SLUGS) {
      expect(owned.has(`/${slug}`), slug).toBe(true);
      expect(paths[`/${slug}`]?.source, slug).toBe(`app/${slug}/page.tsx + data/promo-code-pages.ts#slug=${slug}`);
      expect(labelFor(`/${slug}`), slug).toBeTruthy();
    }
  });

  it('the served sitemap.xml and llms.txt each list every page', async () => {
    const llms = await import('@/app/llms.txt/route');
    const sitemap = await import('@/app/sitemap.xml/route');
    const req = (url: string) => new Request(url, { headers: { host: 'weddingplannerfree.com' } }) as never;
    const a = await (await llms.GET(req('https://weddingplannerfree.com/llms.txt'))).text();
    const b = await (await sitemap.GET(req('https://weddingplannerfree.com/sitemap.xml'))).text();
    for (const slug of SLUGS) { expect(a, `llms.txt ${slug}`).toContain(`https://weddingplannerfree.com/${slug})`); expect(b, `sitemap ${slug}`).toContain(`https://weddingplannerfree.com/${slug}</loc>`); }
  });
});
