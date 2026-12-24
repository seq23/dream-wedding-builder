#!/usr/bin/env node
// Owner ruling 23 Dec 2026: at most 3 new wedding pages a week; 2 of them are the search engine's
// (the third is the authority lane's). The schedule already publishes on 2 days; this holds the same
// limit for a hand start and a re-run, by counting what the engine's ledger already published this
// week (Monday to Sunday, Central). A ledger that cannot be read throws: the run is red, nothing publishes.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const ENGINE_PAGES_PER_WEEK = 2;
const NEVER_PUBLISH = ['validate', 'find', 'check'];

export function weekStart(now) {
  const central = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(now);
  const day = new Date(`${central}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day.toISOString().slice(0, 10);
}

export function cappedStage(wanted, ledger, now = new Date()) {
  if (NEVER_PUBLISH.includes(wanted)) return wanted;
  if (!Array.isArray(ledger?.pages)) throw new Error('NAMED STOP [WEEK_CAP_NO_LEDGER] data/search-loop/pages.json has no page list');
  const since = weekStart(now);
  const redirected = Array.isArray(ledger.redirected) ? ledger.redirected : [];
  const published = [...ledger.pages, ...redirected].filter((page) => String(page?.published_at ?? '').slice(0, 10) >= since).length;
  return published >= ENGINE_PAGES_PER_WEEK ? 'check' : wanted;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const ledger = JSON.parse(readFileSync('data/search-loop/pages.json', 'utf8'));
  console.log(cappedStage(process.argv[2] || 'check', ledger));
}
