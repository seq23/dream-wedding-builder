#!/usr/bin/env node
/**
 * validate:store-links: every app store link the sites can show still lands on the
 * right live listing.
 *
 * config/app-stores.json is the one place the store URLs live; /go/<store> redirects
 * to them and the badges render only for stores marked listed. For each listed store
 * this reads the real listing:
 *   - Google Play: the URL names the configured package (id=<package_id>) and the
 *     listing page answers 200 (Play answers 404 for a package it does not list).
 *   - App Store: the URL names id<app_id>, the listing page answers 200 without redirecting (the stored URL is the final one), and Apple's
 *     lookup API returns exactly that app id with the configured bundle id (the
 *     listing page itself answers 200 even for an app that is not on sale).
 * A store that is not listed is hidden on the sites, so it is reported and skipped,
 * never a failure. Zero stores checked is a failure (Rule 0: a run that checked
 * nothing has not passed). A network error, timeout or unreadable answer fails the
 * store: unknown is never pass.
 *
 * Exit 0 only when every listed store passed and at least one was checked.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const UA = 'Mozilla/5.0 (compatible; DreamWeddingBuilder-store-links/1.0; +https://weddingplannerfree.com/)';
const TIMEOUT_MS = 15000;

async function get(fetchImpl, url) {
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await fetchImpl(url, { redirect: 'follow', headers: { 'User-Agent': UA, 'Accept-Language': 'en-US' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
      const body = await response.text();
      if (response.status >= 500 && attempt < 3) continue;
      return { status: response.status, body, finalUrl: response.url || url };
    } catch (error) {
      if (attempt === 3) return { status: null, body: '', error: String(error?.message ?? error) };
    }
  }
  return { status: null, body: '', error: 'unreachable' };
}

const answered = (res) => (res.status === null ? `no answer (${res.error})` : `HTTP ${res.status}`);

async function checkGooglePlay(store, fetchImpl) {
  const problems = [];
  if (!store.package_id) return ['no package_id in config'];
  let named = null;
  try { named = new URL(store.url).searchParams.get('id'); } catch { return [`url is not a URL: ${store.url}`]; }
  if (named !== store.package_id) problems.push(`url names package ${named ?? '(none)'}, config says ${store.package_id}`);
  const page = await get(fetchImpl, store.url);
  if (page.status !== 200) problems.push(`listing ${store.url} answered ${answered(page)}`);
  else if (!page.body.includes(store.package_id)) problems.push(`listing answered 200 but its page never names ${store.package_id}`);
  return problems;
}

async function checkAppStore(store, fetchImpl) {
  const problems = [];
  if (!store.app_id || !store.bundle_id) return ['no app_id or bundle_id in config'];
  if (!new RegExp(`/id${store.app_id}(?:[/?#]|$)`).test(store.url)) problems.push(`url ${store.url} does not name id${store.app_id}`);
  const page = await get(fetchImpl, store.url);
  if (page.status !== 200) problems.push(`listing ${store.url} answered ${answered(page)}`);
  // A link that Apple redirects is a redirect chain behind our own /go/ redirect (Ahrefs: "3XX redirect"): store the final URL.
  else if (page.finalUrl && page.finalUrl !== store.url) problems.push(`listing ${store.url} redirects to ${page.finalUrl}: put that URL in config/app-stores.json`);
  const lookupUrl = `https://itunes.apple.com/lookup?id=${store.app_id}&country=us`;
  const lookup = await get(fetchImpl, lookupUrl);
  if (lookup.status !== 200) return [...problems, `lookup ${lookupUrl} answered ${answered(lookup)}`];
  let data;
  try { data = JSON.parse(lookup.body); } catch { return [...problems, 'lookup answered something that is not JSON']; }
  const app = Array.isArray(data?.results) ? data.results.find((item) => String(item.trackId) === String(store.app_id)) : null;
  if (!app) problems.push(`lookup returned no app with id ${store.app_id} (resultCount ${data?.resultCount ?? '?'}): the listing is not on sale`);
  else if (app.bundleId !== store.bundle_id) problems.push(`lookup says app ${store.app_id} is ${app.bundleId}, config says ${store.bundle_id}`);
  return problems;
}

const CHECKERS = { 'google-play': checkGooglePlay, 'app-store': checkAppStore };

/** Returns { checked, hidden, failures: [{ store, problems }] }. Pure apart from fetchImpl. */
export async function checkStoreLinks(config, fetchImpl = fetch) {
  const stores = config?.stores && typeof config.stores === 'object' ? config.stores : {};
  const result = { checked: [], hidden: [], failures: [] };
  for (const [id, store] of Object.entries(stores)) {
    if (store?.listed !== true) { result.hidden.push(id); continue; }
    const checker = CHECKERS[id];
    const problems = checker ? await checker(store, fetchImpl) : [`no checker for store "${id}": the sites would show a link nothing verifies`];
    result.checked.push(id);
    if (problems.length) result.failures.push({ store: id, problems });
  }
  return result;
}

export function verdict(result) {
  if (result.checked.length === 0) return { ok: false, line: `NAMED STOP [NO_STORE_LINKS_CHECKED]: zero listed stores in config/app-stores.json (hidden: ${result.hidden.join(', ') || 'none'}). A run that checked nothing has not passed.` };
  if (result.failures.length) return { ok: false, line: `STORE_LINK_FAILED: ${result.failures.map((f) => `${f.store}: ${f.problems.join('; ')}`).join(' | ')}` };
  return { ok: true, line: `store links OK: ${result.checked.length} checked (${result.checked.join(', ')})${result.hidden.length ? `, hidden and skipped: ${result.hidden.join(', ')}` : ''}` };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const config = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'config/app-stores.json'), 'utf8'));
  const result = await checkStoreLinks(config);
  for (const id of result.checked) {
    const failure = result.failures.find((f) => f.store === id);
    console.log(failure ? `FAIL ${id}: ${failure.problems.join('; ')}` : `ok   ${id}: ${config.stores[id].url}`);
  }
  for (const id of result.hidden) console.log(`skip ${id}: not listed, its button is hidden`);
  const { ok, line } = verdict(result);
  (ok ? console.log : console.error)(line);
  process.exit(ok ? 0 : 1);
}
