import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement, ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readSwitch, SWITCH_URL } from '@/app/api/posting-switch/switch';
import { GET } from '@/app/api/posting-switch/route';
import partners from '@/data/affiliates/partners.json';

// The component's one state and one effect, run by hand: this suite has no DOM.
const hooks = vi.hoisted(() => ({ values: [] as unknown[], effects: [] as (() => void)[] }));
vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  useState: (initial: unknown) => {
    if (hooks.values.length === 0) hooks.values.push(initial);
    return [hooks.values[0], (next: unknown) => { hooks.values[0] = next; }];
  },
  useEffect: (effect: () => void) => { hooks.effects.push(effect); }
}));

afterEach(() => { hooks.values.length = 0; hooks.effects.length = 0; vi.unstubAllGlobals(); });

const answering = (body: unknown, status = 200) => (async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })) as typeof fetch;
const failing = (async () => { throw new Error('no answer'); }) as typeof fetch;

describe('the Boss OS switch as this site reads it', () => {
  it('asks for this sender by name', async () => {
    const asked: string[] = [];
    await readSwitch((async (url: string) => { asked.push(url); return new Response('{}'); }) as unknown as typeof fetch);
    expect(asked).toEqual([SWITCH_URL]);
    expect(SWITCH_URL).toBe('https://boss.sequoiataylor.com/api/public/posting/dream-wedding-affiliate-links');
  });
  it('says on or held only for a well formed answer', async () => {
    expect(await readSwitch(answering({ v: 1, post: true, held: [] }))).toBe('on');
    expect(await readSwitch(answering({ v: 1, post: false, held: [['2026-12-04', null]] }))).toBe('held');
  });
  it.each([
    ['an error status', answering({ v: 1, post: true, held: [] }, 500)],
    ['no answer', failing],
    ['not JSON', answering('<html>')],
    ['null', answering(null)],
    ['another version', answering({ v: 2, post: true, held: [] })],
    ['post that is not a yes or no', answering({ v: 1, post: 'true', held: [] })],
    ['no held list', answering({ v: 1, post: true })]
  ])('is unreadable on %s', async (_name, fetchImpl) => {
    expect(await readSwitch(fetchImpl)).toBe('unreadable');
  });
  it('the route answers 200 with the state in x-posting-switch, never cached', async () => {
    for (const [fetchImpl, state] of [[answering({ v: 1, post: true, held: [] }), 'on'], [answering({ v: 1, post: false, held: [] }), 'held'], [failing, 'unreadable']] as const) {
      vi.stubGlobal('fetch', fetchImpl);
      const res = await GET();
      expect(res.status).toBe(200);
      expect(res.headers.get('x-posting-switch')).toBe(state);
      expect(res.headers.get('cache-control')).toBe('no-store');
    }
  });
});

describe('partner links obey the switch', () => {
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
  /** First draw, then the answer from this site's own route, then the second draw. */
  async function drawn(fetchImpl: typeof fetch) {
    const { AffiliatePicks } = await import('@/components/AffiliatePicks');
    const first = AffiliatePicks({ placement: 'guide-pages' });
    vi.stubGlobal('fetch', fetchImpl);
    hooks.effects[0]();
    await settle();
    const second = AffiliatePicks({ placement: 'guide-pages' });
    return { first, html: second ? renderToStaticMarkup(second) : '' };
  }
  const header = (value: string | null, status = 200) => (async (url: string) => {
    expect(url).toBe('/api/posting-switch');
    return new Response('{}', { status, headers: value ? { 'x-posting-switch': value } : {} });
  }) as unknown as typeof fetch;

  it('switch on: Amazon only, disclosure above the first link, rel sponsored nofollow', async () => {
    const { first, html } = await drawn(header('on'));
    expect(first).toBeNull();
    expect(html.match(/<a /g)).toHaveLength(1);
    expect(html).toContain('href="https://www.amazon.com/wedding?tag=seq23-20"');
    expect(html).toContain('rel="sponsored nofollow noopener"');
    expect(html).toContain('we may earn a commission');
    expect(html).toContain('As an Amazon Associate we earn from qualifying purchases.');
    expect(html.indexOf('data-testid="affiliate-disclosure"')).toBeGreaterThan(-1);
    expect(html.indexOf('data-testid="affiliate-disclosure"')).toBeLessThan(html.indexOf('<a '));
  });
  it.each([
    ['held', header('held')],
    ['unreadable', header('unreadable')],
    ['an error from the route', header('on', 500)],
    ['no switch header', header(null)],
    ['no answer', failing]
  ])('%s: nothing at all', async (_name, fetchImpl) => {
    const { first, html } = await drawn(fetchImpl);
    expect(first).toBeNull();
    expect(html).toBe('');
  });
});

describe('guide pages carry the links only once guide_links_on is set', () => {
  const holds = (node: ReactNode, component: unknown): boolean => {
    if (Array.isArray(node)) return node.some((child) => holds(child, component));
    if (!node || typeof node !== 'object') return false;
    const element = node as ReactElement<{ children?: ReactNode }>;
    return element.type === component || holds(element.props?.children, component);
  };
  async function guideHasPicks(on: boolean) {
    vi.resetModules();
    vi.doMock('@/data/affiliates/partners.json', () => ({ default: { ...partners, guide_links_on: on } }));
    const { default: Guide } = await import('@/app/guides/[slug]/page');
    const { AffiliatePicks } = await import('@/components/AffiliatePicks');
    const { shippingPages } = await import('@/lib/authority-registry');
    const found = holds(await Guide({ params: Promise.resolve({ slug: shippingPages[0].slug }) }), AffiliatePicks);
    vi.doUnmock('@/data/affiliates/partners.json');
    return found;
  }
  it('off: no link block on the page', async () => {
    expect(await guideHasPicks(false)).toBe(false);
  });
  it('on: the Amazon block is on the page', async () => {
    expect(await guideHasPicks(true)).toBe(true);
  });
});
