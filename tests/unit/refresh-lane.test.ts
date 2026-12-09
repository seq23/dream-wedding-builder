import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// The refresh lane pays down the refresh debt cadence_gate.js holds publishing on.
// These cases pin that a refresh is a real, fact-guarded content change and never a
// date bump: invented figures, names and citations are refused, a reword is refused,
// a rejected page is recorded with its reason, and an accepted one changes content.

const ROOT = process.cwd();
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const lane: any = await import(path.join(ROOT, 'scripts/cadence/refresh_lane.mjs'));
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const { resetFreeReader, PaidCostError }: any = await import(path.join(ROOT, 'scripts/llm/plan_reader.mjs'));

const OLD = {
  title: 'How to Plan a $20,000 Wedding Budget',
  summary: 'A $20,000 plan can support more vendor depth, but it still needs category caps and contract-level tracking.',
  recommendation: 'Set priority percentages, compare inclusive versus blank-space venue costs, record taxes and service charges, track cash by month, and require a tradeoff whenever one category expands.',
  working_example: 'Example: moving $1,500 into photography should identify the exact category that gives up $1,500 rather than raising the total silently.',
};
const GOOD = {
  summary: 'A $20,000 wedding budget works when every category has a written cap and each vendor amount is tracked from quote to signed contract, because extra vendor depth only helps if the caps hold.',
  recommendation: 'First set priority percentages for each category, then compare inclusive and blank-space venue costs with taxes and service charges included, schedule the cash due each month, and record which category gives ground whenever another one grows.',
  working_example: 'Example: if photography rises by $1,500, the budget names the category that gives up $1,500 before anything is signed, so the $20,000 total stays fixed instead of drifting.',
};

describe('refresh lane fact guards', () => {
  it('accepts a substantive rewrite that adds no figure, name or claim', () => {
    expect(lane.factGuard(OLD, GOOD)).toEqual([]);
  });
  it('refuses a figure the page does not already carry', () => {
    const p = lane.factGuard(OLD, { ...GOOD, working_example: 'Example: if photography rises by $2,500, name the category that gives up $2,500 before anything is signed.' });
    expect(p.join(' ')).toMatch(/introduces the figure "2500"/);
  });
  it('refuses an invented person, brand or reviewer', () => {
    const p = lane.factGuard(OLD, { ...GOOD, summary: GOOD.summary.replace('A $20,000 wedding budget works', 'Planner Jane Doe says a $20,000 wedding budget works') });
    expect(p.join(' ')).toMatch(/proper noun "Jane"/);
  });
  it('refuses citation and statistic language', () => {
    const p = lane.factGuard(OLD, { ...GOOD, summary: `According to a survey, ${GOOD.summary.charAt(0).toLowerCase()}${GOOD.summary.slice(1)}` });
    expect(p.join(' ')).toMatch(/claim language/);
  });
  it('refuses a reword of a few words - a refresh is not a date bump with extra steps', () => {
    const p = lane.factGuard(OLD, { ...OLD, summary: OLD.summary.replace('still needs', 'still requires') });
    expect(p.join(' ')).toMatch(/reword, not a refresh|unchanged/);
  });
  it('keeps the Example: hedge on the working example', () => {
    const p = lane.factGuard(OLD, { ...GOOD, working_example: GOOD.working_example.replace('Example: if', 'If') });
    expect(p.join(' ')).toMatch(/Example:/);
  });
  it('paces the queue to drain in about two weeks', () => {
    expect(lane.perRun(43, 67)).toBe(4);
    expect(lane.perRun(5, 30)).toBe(1);
    expect(lane.perRun(0, 0)).toBe(0);
  });
  it('owes no queue for stale pages it can never refresh unless they hold the publishing hold', () => {
    expect(lane.owedQueue(4, 0, 0)).toBe(0); // four hub pages, nothing needed, no guide to refresh
    expect(lane.owedQueue(4, 0, 2)).toBe(4); // a guide it could refresh is waiting
    expect(lane.owedQueue(4, 3, 0)).toBe(4); // the hold needs refreshes and none can be made: still a stall
    const run = (at: string, queued: number) => ({ at, refreshed: 0, queued });
    const days = ['2026-12-05', '2026-12-06', '2026-12-07'];
    expect(lane.stalled({ runs: days.map((d) => run(d, lane.owedQueue(4, 0, 0))) })).toBe(false);
    expect(lane.stalled({ runs: days.map((d) => run(d, lane.owedQueue(4, 3, 0))) })).toBe(true);
  });
  it('calls a lane stalled only after three run days with nothing refreshed and a queue', () => {
    const run = (at: string, refreshed: number, queued = 60) => ({ at, refreshed, queued });
    expect(lane.stalled({ runs: [run('2026-11-01', 0), run('2026-11-02', 0)] })).toBe(false);
    expect(lane.stalled({ runs: [run('2026-11-01', 0), run('2026-11-02', 0), run('2026-11-03', 0)] })).toBe(true);
    expect(lane.stalled({ runs: [run('2026-11-01', 0), run('2026-11-02', 2), run('2026-11-03', 0)] })).toBe(false);
    expect(lane.stalled({ runs: [run('2026-11-01', 0, 0), run('2026-11-02', 0, 0), run('2026-11-03', 0, 0)] })).toBe(false);
  });
});

describe('refresh lane run', () => {
  function fixture() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'refresh-lane-'));
    for (const rel of ['data/authority/content_registry.json', 'data/authority/guide_composition_spec.json', 'data/authority/editorial_seeds.json', 'data/cadence/policy.json', 'data/search_intelligence/targets.json']) {
      fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
      fs.copyFileSync(path.join(ROOT, rel), path.join(dir, rel));
    }
    fs.cpSync(path.join(ROOT, 'artifacts/sitemaps'), path.join(dir, 'artifacts/sitemaps'), { recursive: true });
    // A stale-queue fixture must stay stale when production pages are refreshed.
    for (const file of fs.readdirSync(path.join(dir, 'artifacts/sitemaps'))) { const target = path.join(dir, 'artifacts/sitemaps', file); fs.writeFileSync(target, fs.readFileSync(target, 'utf8').replace(/<lastmod>[^<]+<\/lastmod>/g, '<lastmod>2026-07-30</lastmod>')); }
    return dir;
  }
  // A stand-in for the $0 model: rewrites the sentences it was sent, either
  // honestly or by inventing a figure.
  const model = (invent: boolean) => async (_url: string, init: { body: string }) => {
    const req = JSON.parse(init.body);
    const cur = JSON.parse(req.messages[1].content).current;
    const lc = (s: string) => s.charAt(0).toLowerCase() + s.slice(1).replace(/\.$/, '');
    const reply = {
      summary: `Put simply, ${lc(cur.summary)}, and that holds only while one written record is kept current.`,
      recommendation: `Work in this order: ${lc(cur.recommendation)}, then check each change against that single record.`,
      working_example: invent ? 'Example: a couple who kept one written record of every quote and contract saved 37 percent against their first estimate.' : `${cur.working_example.replace(/\.$/, '')}, which the written record makes visible at once.`,
      change_note: 'tightened',
    };
    const body = JSON.stringify({ model: req.model, choices: [{ message: { content: JSON.stringify(reply) } }], usage: { cost: 0 } });
    return { ok: true, status: 200, headers: new Headers(), json: async () => JSON.parse(body), text: async () => body };
  };
  // The model plan (boss-os chains.json) as the shared reader reads it, stubbed so
  // the run never depends on the network: kind 4 walks its one $0 OpenRouter lane.
  const PLAN = {
    version: 1, cooldownMinutes: 1, geminiKeyPool: ['RL_TEST_GEMINI_KEY'],
    models: { gemini_free: ['gemini-test'], openrouter_free: ['test/free-model:free'], workers_ai: '@cf/test' },
    lanes: { gemini_free: { pay: 'free' }, openrouter_free: { pay: 'free' }, claude_api: { pay: 'capped' } },
    kinds: { 4: { name: 'public_bulk', order: [{ lane: 'gemini_free' }, { lane: 'openrouter_free' }, { lane: 'claude_api' }] } },
  };
  const KEY = { OPENROUTER_API_KEY: 'test' };
  beforeEach(() => resetFreeReader());

  it('refreshes the oldest guides, changes their content, authorises them through the freeze and records the run', async () => {
    const dir = fixture();
    const before = JSON.parse(fs.readFileSync(path.join(dir, 'data/authority/content_registry.json'), 'utf8'));
    const receipt = await lane.runLane({ root: dir, env: KEY, plan: PLAN, fetchImpl: model(false), today: new Date('2026-10-31'), log: () => {} });
    expect(receipt.outcome).toBe('REFRESHED');
    expect(receipt.refreshed.length).toBe(receipt.per_run);
    expect(receipt.per_run).toBeGreaterThan(0);
    const after = JSON.parse(fs.readFileSync(path.join(dir, 'data/authority/content_registry.json'), 'utf8'));
    for (const r of receipt.refreshed) {
      const slug = r.route.replace('/guides/', '');
      const a = after.pages.find((p: { slug: string }) => p.slug === slug);
      const b = before.pages.find((p: { slug: string }) => p.slug === slug);
      expect(a.summary).not.toBe(b.summary);
      expect(a.updated_at).toBe('2026-10-31');
    }
    const untouched = before.pages.filter((p: { slug: string }) => !receipt.refreshed.some((r: { route: string }) => r.route === `/guides/${p.slug}`));
    for (const b of untouched) expect(after.pages.find((p: { slug: string }) => p.slug === b.slug)).toEqual(b);
    const scope = JSON.parse(fs.readFileSync(path.join(dir, 'data/release/active_mutation_scope.json'), 'utf8'));
    expect(scope.routes).toEqual(receipt.refreshed.map((r: { route: string }) => r.route).sort());
    const ledger = JSON.parse(fs.readFileSync(path.join(dir, 'data/cadence/refresh_lane_ledger.json'), 'utf8'));
    expect(ledger.runs.at(-1)).toMatchObject({ outcome: 'REFRESHED', refreshed: receipt.refreshed.length });
  });

  it('refuses an invented figure, records why, and leaves the registry untouched', async () => {
    const dir = fixture();
    const before = fs.readFileSync(path.join(dir, 'data/authority/content_registry.json'), 'utf8');
    const receipt = await lane.runLane({ root: dir, env: KEY, plan: PLAN, fetchImpl: model(true), today: new Date('2026-10-31'), log: () => {} });
    expect(receipt.outcome).toBe('NONE_PASSED_GUARDS');
    expect(receipt.rejected.length).toBeGreaterThan(0);
    expect(fs.readFileSync(path.join(dir, 'data/authority/content_registry.json'), 'utf8')).toBe(before);
    const ledger = JSON.parse(fs.readFileSync(path.join(dir, 'data/cadence/refresh_lane_ledger.json'), 'utf8'));
    const rejectedEntry = ledger.pages[receipt.rejected[0].route];
    expect(rejectedEntry.status).toBe('REJECTED');
    expect(rejectedEntry.reason).toMatch(/figure|claim language/);
  });

  it('names a stop instead of generating when no free model key is present', async () => {
    const dir = fixture();
    const receipt = await lane.runLane({ root: dir, env: {}, plan: PLAN, fetchImpl: model(false), today: new Date('2026-10-31'), log: () => {} });
    expect(receipt.outcome).toBe('MODEL_UNAVAILABLE');
    expect(receipt.stop).toBe('FREE_MODEL_KEY_MISSING');
    expect(receipt.refreshed).toEqual([]);
  });

  it('names a stop and generates nothing when every $0 lane on the plan is down', async () => {
    const dir = fixture();
    const before = fs.readFileSync(path.join(dir, 'data/authority/content_registry.json'), 'utf8');
    const down = async () => ({ ok: false, status: 503, headers: new Headers(), json: async () => ({}), text: async () => '{"error":{"message":"down"}}' });
    const receipt = await lane.runLane({ root: dir, env: KEY, plan: PLAN, fetchImpl: down, today: new Date('2026-10-31'), log: () => {} });
    expect(receipt.outcome).toBe('MODEL_UNAVAILABLE');
    expect(receipt.stop).toBe('NO_FREE_MODEL');
    expect(fs.readFileSync(path.join(dir, 'data/authority/content_registry.json'), 'utf8')).toBe(before);
  });

  it('keeps a model call inside the lane budget instead of waiting out the reader', async () => {
    const dir = fixture();
    const hang = (_url: string, init: { signal: AbortSignal }) => new Promise((_resolve, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted'))));
    const t0 = Date.now();
    const receipt = await lane.runLane({ root: dir, env: KEY, plan: PLAN, fetchImpl: hang, budgetMs: 300, today: new Date('2026-10-31'), log: () => {} });
    expect(Date.now() - t0).toBeLessThan(4000);
    expect(receipt.outcome).toBe('MODEL_UNAVAILABLE');
    expect(receipt.refreshed).toEqual([]);
  });

  it('fails the run on a reported cost instead of keeping the answer', async () => {
    const dir = fixture();
    const priced = async (url: string, init: { body: string }) => {
      const body = JSON.stringify({ model: JSON.parse(init.body).model, choices: [{ message: { content: '{}' } }], usage: { cost: 0.0004 } });
      return { ok: true, status: 200, headers: new Headers(), json: async () => JSON.parse(body), text: async () => body };
    };
    await expect(lane.runLane({ root: dir, env: KEY, plan: PLAN, fetchImpl: priced, today: new Date('2026-10-31'), log: () => {} })).rejects.toBeInstanceOf(PaidCostError);
  });
});

describe('refresh lane reply parsing', () => {
  const obj = { summary: 'a', recommendation: 'b', working_example: 'Example: c' };
  it('finds the object behind prose, fences and braces in a reasoning block', () => {
    expect(lane.parseReply(`<think>use {braces} here</think>Sure:\n\`\`\`json\n${JSON.stringify(obj)}\n\`\`\``)).toMatchObject(obj);
    expect(lane.parseReply(`Plan {draft}: then ${JSON.stringify(obj)} done {x}`)).toMatchObject(obj);
  });
  it('returns null when no object carries the three sentences', () => {
    expect(lane.parseReply('{"summary": "only one"}')).toBeNull();
    expect(lane.parseReply('no json at all')).toBeNull();
  });
});
