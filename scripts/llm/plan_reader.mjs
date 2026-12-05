#!/usr/bin/env node
// The model door for scripts in this repo (public content and internal ops).
//
// Owner policy, 11 Oct 2026: "nothing should be paid". Which models run is the
// model plan (boss-os src/shared/models/chains.json, her yes 4 Dec 2026), read by
// the shared free reader (search-loop/free-reader): kind 4 (public_bulk), its $0
// lanes only, first to last. This file lists no models of its own. It refuses to
// run unless config/llm_routing.json keeps max_cost_usd 0 and no paid fallback.
// When no free model answers it returns the reader's named stop (nothing
// generated). A non-zero cost, or an answer from a model off the plan, throws
// PaidCostError and fails the run loudly.
//
// The app's own AI (lib/ai-draft.ts, lib/wedding-read.ts) reads a couple's own
// wedding details inside the Worker and still goes through free_router.mjs with
// its D1 ceilings; scripts never do (validate_zero_paid_llm.mjs refuses it).
//
// CLI (used by the weekly search-intelligence cycle and by hand):
//   node scripts/llm/plan_reader.mjs --check          the plan reads and kind 4's OpenRouter models are still $0
//   node scripts/llm/plan_reader.mjs --check --ping   ...and one free model answers a marked TEST prompt
// Every CLI run prints exactly one `PLAN_READER_RECEIPT {...}` line.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { freeRead, checkFree, PaidCostError, resetFreeReader } from 'search-loop/free-reader';

export { PaidCostError, resetFreeReader };
export const PLAN_KIND = 4;
const CONFIG_PATH = path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'), 'config', 'llm_routing.json');

export function readConfig(file = CONFIG_PATH) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

// The two policy lines that bind every model call here. A config that allows a
// cost or a paid fallback is refused before any model is asked.
export function planPolicyErrors(c) {
  if (!c || typeof c !== 'object') return ['config/llm_routing.json is missing or not an object'];
  const e = [];
  if (c.policy?.max_cost_usd !== 0) e.push(`policy.max_cost_usd must be exactly 0 (found ${JSON.stringify(c.policy?.max_cost_usd)})`);
  if (c.policy?.paid_fallback !== false) e.push('policy.paid_fallback must be false');
  return e;
}

// Ask the plan's kind 4, $0 lanes only. Returns {status:'OK', model, lane, content,
// cost_usd:0} or {status:'NAMED_STOP', stop, reason, generated:false}. Throws
// PaidCostError on any reported cost or an answer from a model off the plan, and
// an Error with code POLICY_REFUSED when the config allows a cost.
export async function routeChat({
  messages,
  maxTokens = 1024,
  temperature = 0,
  purpose = 'unspecified',
  env = process.env,
  fetchImpl = globalThis.fetch,
  config = readConfig(),
  plan,
  deadline,
  read = freeRead,
} = {}) {
  const bad = planPolicyErrors(config);
  if (bad.length) throw Object.assign(new Error(`llm routing policy refused: ${bad.join('; ')}`), { code: 'POLICY_REFUSED' });
  if (!Array.isArray(messages) || !messages.length) throw new Error('routeChat: messages are required');
  const r = await read({ kind: PLAN_KIND, messages, maxTokens, temperature, env, fetchImpl, plan, deadline });
  if (!r?.ok) return { status: 'NAMED_STOP', stop: r?.stop || 'NO_FREE_MODEL', reason: r?.reason || 'the free reader returned no answer; nothing was generated', generated: false, cost_usd: 0, purpose, attempts: r?.attempts || [] };
  return { status: 'OK', purpose, model: r.model, lane: r.lane, kind: r.kind, content: r.text, cost_usd: 0, attempts: r.attempts };
}

// Keyless: the plan reads, kind 4 is known, and every OpenRouter model it runs is
// still listed at $0. Returns state OK, FAIL (the plan is unreadable or a model now
// costs money) or UNREAD (OpenRouter's price list could not be read, so $0 is not
// proven). Nothing here ever counts as free by default.
export async function checkPlanPricing({ fetchImpl = globalThis.fetch, env = process.env, check = checkFree } = {}) {
  let r;
  try { r = await check({ kind: PLAN_KIND, ping: false, env, fetchImpl }); } catch (err) { return { state: 'FAIL', problems: [String(err?.message || err)], notes: [] }; }
  if (!r || typeof r !== 'object') return { state: 'FAIL', problems: ['checkFree returned nothing'], notes: [] };
  const problems = r.problems || [];
  const unread = problems.filter((p) => /pricing could not be read/.test(p));
  const state = r.ok ? 'OK' : r.receipt?.stop === 'MODEL_PLAN_UNREADABLE' || problems.length > unread.length ? 'FAIL' : 'UNREAD';
  return { state, problems, notes: r.notes || [], receipt: r.receipt };
}

function receipt(obj) {
  console.log(`PLAN_READER_RECEIPT ${JSON.stringify({ at: new Date().toISOString(), max_cost_usd: 0, ...obj })}`);
}

async function main(argv) {
  const ping = argv.includes('--ping');
  if (!argv.includes('--check')) {
    console.error('usage: plan_reader.mjs --check [--ping]');
    process.exit(2);
  }
  const bad = planPolicyErrors(readConfig());
  if (bad.length) { receipt({ check: 'policy', state: 'FAIL', problems: bad }); console.error(`::error::llm routing policy refused: ${bad.join('; ')}`); process.exit(1); }
  const pricing = await checkPlanPricing();
  for (const n of pricing.notes) console.log(`note: ${n}`);
  if (pricing.state === 'FAIL') {
    receipt({ check: 'plan', kind: PLAN_KIND, ...pricing });
    console.error(`::error::NAMED STOP FREE_MODEL_CHECK: ${pricing.problems.join('; ')}`);
    process.exit(1);
  }
  // As before this change: a price list we could not read is a named stop and the
  // weekly cycle stays green, but it is never reported as $0.
  if (pricing.state === 'UNREAD') console.log(`NAMED STOP FREE_MODEL_PRICING_UNREAD: ${pricing.problems.join('; ')}\n::warning::NAMED STOP FREE_MODEL_PRICING_UNREAD: $0 is not proven this run`);
  else console.log(`model plan kind ${PLAN_KIND} reads; its OpenRouter models are $0`);
  if (!ping) { receipt({ check: 'plan', kind: PLAN_KIND, ...pricing }); return; }
  let result;
  try {
    result = await routeChat({ purpose: 'plan-reader-health-ping', maxTokens: 64, messages: [{ role: 'user', content: 'TEST plan reader health ping (an automated check, not a real request). Reply with the single word OK.' }] });
  } catch (err) {
    receipt({ check: 'plan+ping', kind: PLAN_KIND, pricing, state: 'FAIL', error: err.message, code: err.code });
    console.error(`::error::${err.message}`);
    process.exit(1);
  }
  const { content, ...rest } = result;
  receipt({ check: 'plan+ping', kind: PLAN_KIND, pricing, ...rest, answer_chars: content ? content.length : 0 });
  // A missing or refused key, or every free lane out, is a named stop and the
  // weekly cycle stays green (as before); a paid cost or an unreadable plan fails it.
  if (result.status !== 'OK') console.log(`NAMED STOP ${result.stop}: ${result.reason}\n::warning::NAMED STOP ${result.stop}: ${result.reason}`);
  else console.log(`free model answered: ${result.lane} ${result.model} (cost $0)`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((err) => { console.error(err); process.exit(1); });
}
