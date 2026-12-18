import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const state: { env: Record<string, unknown> } = { env: {} };
vi.mock('@/lib/cloudflare-runtime', () => ({ runtimeEnv: async () => state.env }));

import { GET as getPlan } from '@/app/api/full-plan/[token]/route';
import { createDownloadToken } from '@/lib/fulfillment';
import {
  FULL_PLAN_KEY, TRADITION_PACKS, TRADITION_STOP, fullPlanView, loadTraditionPacks, mergeTraditions, parseFullPlan, parseTraditionPack, parseTraditionPacks, traditionPackKey
} from '@/lib/full-plan';
import { emptyProgress, taskKey, toggleDone } from '@/lib/plan-progress';
import { productById } from '@/lib/products';

const WINDOWS = ['12-plus', '9-months', '6-months', '3-months', '1-month', 'wedding-week', 'after'];
const LIST = {
  windows: WINDOWS.map(id => ({ id, label: id })),
  tasks: [{ id: 'a-1', window: '12-plus', text: 'Pick a date', daysBefore: 400, owner: 'Both of you', kind: 'task' }]
};
const windowIds = new Set(WINDOWS);
const SRC = 'https://example.org/source';
const pack = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  tasks: [{ id: 's-1', windowId: '6-months', text: ` Meet   the officiant `, source: SRC }, { id: 's-2', window: 'wedding-week', text: 'Rehearsal blessing', source: SRC }],
  ...over
});
const allPacks = () => Object.fromEntries(TRADITION_PACKS.map(p => [traditionPackKey(p.id), JSON.stringify(pack(p.id))]));
const bucket = (objects: Record<string, string>, throwOn?: string) => ({
  get: async (key: string) => {
    if (key === throwOn) throw new Error('R2 is down');
    return key in objects ? { text: async () => objects[key] } : null;
  }
});
const SECRET = 's3';
const call = (t: string) => getPlan(new NextRequest('https://weddingplannerfree.com/api/full-plan/x'), { params: Promise.resolve({ token: t }) });
const db = (row: unknown) => ({ prepare: () => ({ bind: () => ({ first: async () => row }) }) });

afterEach(() => vi.restoreAllMocks());

describe('parsing a tradition pack', () => {
  it('reads the real file shape (windowId) and the plan shape (window), cleans the text and takes the name from our own list', () => {
    const parsed = parseTraditionPack(pack('hindu', { name: 'Whatever the file says' }), windowIds)!;
    expect(parsed.name).toBe('Hindu');
    expect(parsed.tasks).toEqual([
      { id: 's-1', window: '6-months', text: 'Meet the officiant', source: SRC },
      { id: 's-2', window: 'wedding-week', text: 'Rehearsal blessing', source: SRC }
    ]);
  });

  it('refuses a whole pack when any one step is unusable, never half of it', () => {
    const bad = (step: Record<string, unknown>) => parseTraditionPack(pack('jewish', { tasks: [pack('x').tasks[0], { ...pack('x').tasks[1], ...step }] }), windowIds);
    expect(bad({})).not.toBeNull();
    expect(bad({ source: 'http://example.org/plain' })).toBeNull();
    expect(bad({ source: 'https://user:pw@example.org/x' })).toBeNull();
    expect(bad({ source: 'javascript:alert(1)' })).toBeNull();
    expect(bad({ source: undefined })).toBeNull();
    expect(bad({ window: 'next-year' })).toBeNull();
    expect(bad({ text: '   ' })).toBeNull();
    expect(bad({ id: 's-1' })).toBeNull();
    expect(bad({ id: 'Bad Id!' })).toBeNull();
  });

  it('refuses an unknown pack id, an empty pack and a non-object', () => {
    expect(parseTraditionPack(pack('made-up'), windowIds)).toBeNull();
    expect(parseTraditionPack(pack('hindu', { tasks: [] }), windowIds)).toBeNull();
    expect(parseTraditionPack(null, windowIds)).toBeNull();
    expect(parseTraditionPack('catholic', windowIds)).toBeNull();
  });

  it('keeps the valid packs in our fixed order and drops the bad ones', () => {
    const parsed = parseTraditionPacks([pack('nigerian'), pack('made-up'), pack('catholic'), pack('hindu', { tasks: [] })], windowIds);
    expect(parsed.map(p => p.id)).toEqual(['catholic', 'nigerian']);
    expect(parseTraditionPacks('nope', windowIds)).toEqual([]);
  });

  it('merges a stored pack in when the fresh answer lacks it, and prefers the fresh one', () => {
    const fresh = [parseTraditionPack(pack('hindu', { tasks: [{ id: 'n', windowId: '1-month', text: 'New', source: SRC }] }), windowIds)!];
    const stored = [parseTraditionPack(pack('hindu'), windowIds)!, parseTraditionPack(pack('jewish'), windowIds)!];
    const merged = mergeTraditions(fresh, stored);
    expect(merged.map(p => p.id)).toEqual(['hindu', 'jewish']);
    expect(merged[0].tasks[0].text).toBe('New');
    expect(mergeTraditions(undefined, undefined)).toEqual([]);
  });

  it('the plan list parser carries parsed traditions and ignores a damaged traditions field', () => {
    expect(parseFullPlan({ ...LIST, traditions: [pack('hindu')] })!.traditions?.map(p => p.id)).toEqual(['hindu']);
    expect(parseFullPlan({ ...LIST, traditions: 'junk' })).not.toBeNull();
    expect(parseFullPlan({ ...LIST, traditions: 'junk' })!.traditions ?? []).toEqual([]);
  });
});

describe('loading the packs when storage fails', () => {
  const stops = () => vi.spyOn(console, 'error').mockImplementation(() => {});

  it('serves every pack when all seven are there', async () => {
    const out = await loadTraditionPacks(bucket(allPacks()), 't', windowIds);
    expect(out.packs.map(p => p.id)).toEqual(TRADITION_PACKS.map(p => p.id));
    expect(out.missing).toEqual([]);
  });

  it('a missing pack, an unreadable pack and a thrown read are each a named stop and are left out', async () => {
    const spy = stops();
    const objects = allPacks();
    delete objects[traditionPackKey('catholic')];
    objects[traditionPackKey('hindu')] = '{not json';
    objects[traditionPackKey('jewish')] = JSON.stringify(pack('jewish', { tasks: [{ id: 'x', windowId: 'nope', text: 't', source: SRC }] }));
    const out = await loadTraditionPacks(bucket(objects, traditionPackKey('mexican')), 't', windowIds);
    expect(out.missing).toEqual(['catholic', 'hindu', 'jewish', 'mexican']);
    expect(out.packs.map(p => p.id)).toEqual(['muslim-nikah', 'nigerian', 'chinese-tea'].sort((a, b) => TRADITION_PACKS.findIndex(p => p.id === a) - TRADITION_PACKS.findIndex(p => p.id === b)));
    const logged = spy.mock.calls.map(c => JSON.parse(String(c[0])));
    expect(logged).toHaveLength(4);
    for (const line of logged) expect(line).toMatchObject({ event: 'NAMED_STOP', stop: TRADITION_STOP });
    expect(logged.find(l => l.reason === 'R2 is down')).toBeTruthy();
  });

  it('no storage binding at all: every pack is reported missing, nothing is invented', async () => {
    stops();
    const out = await loadTraditionPacks(undefined, 't', windowIds);
    expect(out.packs).toEqual([]);
    expect(out.missing).toEqual(TRADITION_PACKS.map(p => p.id));
  });
});

describe('the route the paid page reads', () => {
  const buyer = async (objects: Record<string, string>) => {
    process.env.DOWNLOAD_SIGNING_SECRET = SECRET;
    state.env = { PRODUCT_RELEASES: bucket(objects), DB: db({ id: 'e1', status: 'ACTIVE', sku: productById('checklist-pdf')!.sku }) };
    return call(createDownloadToken('e1', Date.now() + 60_000, SECRET));
  };
  it('returns the plan with all seven packs, and still the plan with an empty missing list', async () => {
    const res = await buyer({ [FULL_PLAN_KEY]: JSON.stringify(LIST), ...allPacks() });
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.traditions.map((p: { id: string }) => p.id)).toEqual(TRADITION_PACKS.map(p => p.id));
    expect(body.traditions_missing).toEqual([]);
    expect(body.tasks).toHaveLength(1);
  });
  it('a missing pack never blocks the plan: it is flagged in traditions_missing', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const objects = allPacks();
    delete objects[traditionPackKey('nigerian')];
    const body = await (await buyer({ [FULL_PLAN_KEY]: JSON.stringify(LIST), ...objects })).json();
    expect(body.ok).toBe(true);
    expect(body.traditions_missing).toEqual(['nigerian']);
    expect(body.traditions).toHaveLength(6);
  });
});

describe('the dated view with traditions', () => {
  const list = () => parseFullPlan({ ...LIST, traditions: [pack('hindu'), pack('jewish')] })!;
  const taskIds = (v: ReturnType<typeof fullPlanView>) => v.sections.flatMap(s => s.tasks.map(t => t.id));

  it('puts each tradition step in its window, dated at the window end, tagged with its pack and source', () => {
    const view = fullPlanView(list(), '2027-10-15', '2026-11-10', emptyProgress());
    const step = view.sections.flatMap(s => s.tasks).find(t => t.id === 'tradition:hindu:s-1')!;
    expect(step).toMatchObject({ window: '6-months', text: 'Meet the officiant', tradition: { id: 'hindu', name: 'Hindu', source: SRC } });
    expect(step.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(view.sections.find(s => s.id === 'wedding-week')!.tasks.some(t => t.id === 'tradition:jewish:s-2')).toBe(true);
    expect(view.total).toBe(1 + 4);
  });

  it('a hidden tradition leaves the view and the totals, and ticks on a shown one count', () => {
    const progress = toggleDone(emptyProgress(), taskKey('6-months', 'Meet the officiant'), '2026-11-10T12:00:00Z');
    const all = fullPlanView(list(), '2027-10-15', '2026-11-10', progress);
    const hidden = fullPlanView(list(), '2027-10-15', '2026-11-10', progress, ['jewish']);
    expect(taskIds(hidden).some(id => id.startsWith('tradition:jewish'))).toBe(false);
    expect(taskIds(hidden).filter(id => id.startsWith('tradition:hindu'))).toHaveLength(2);
    expect(all.total).toBe(5);
    expect(hidden.total).toBe(3);
    expect(all.done).toBe(2);
    expect(fullPlanView(list(), '2027-10-15', '2026-11-10', emptyProgress(), TRADITION_PACKS.map(p => p.id)).total).toBe(1);
  });

  it('no wedding date, no tradition steps: never an undated list', () => {
    expect(fullPlanView(list(), '', '2026-11-10', emptyProgress()).sections).toEqual([]);
  });

  it('a plan without packs is exactly what it was before', () => {
    const plain = parseFullPlan(LIST)!;
    expect(taskIds(fullPlanView(plain, '2027-10-15', '2026-11-10', emptyProgress()))).toEqual(['a-1']);
  });
});
