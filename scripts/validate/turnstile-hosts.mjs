// Every domain that serves the free-sample form must be on the Turnstile widget's hostname list:
// off the list, Cloudflare refuses the challenge in the browser (error 110200) and nobody there
// can get the sample. Reads the live widget; a list it cannot read is unknown, never a pass.
// Widget read: https://developers.cloudflare.com/api/resources/turnstile/subresources/widgets/methods/get/
// Hostname rules (a listed name covers its subdomains): https://developers.cloudflare.com/turnstile/concepts/hostname-management/
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

/** The canonical domains: each sells a product, and every product page carries the sample form. */
export function formHosts() {
  return Object.keys(JSON.parse(fs.readFileSync('data/seo/route_ownership.json', 'utf8')).hosts ?? {});
}

export function siteKey() {
  return fs.readFileSync('lib/turnstile.ts', 'utf8').match(/TURNSTILE_SITE_KEY = '([^']+)'/)?.[1];
}

export async function checkTurnstileHosts({ hosts, sitekey, account, token, fetchImpl = fetch }) {
  const unknown = (why) => ({ ok: false, line: `NAMED STOP [TURNSTILE_HOSTS_UNKNOWN] ${why}` });
  if (!hosts.length) return unknown('no domain found in data/seo/route_ownership.json');
  if (!sitekey) return unknown('no site key found in lib/turnstile.ts');
  if (!account || !token) return unknown('CLOUDFLARE_ACCOUNT_ID or CLOUDFLARE_API_TOKEN is not set');
  let status;
  let body;
  try {
    const res = await fetchImpl(`https://api.cloudflare.com/client/v4/accounts/${account}/challenges/widgets/${sitekey}`,
      { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20000) });
    status = res.status;
    body = await res.json();
  } catch (error) {
    return unknown(`the widget could not be read (${status ? `HTTP ${status}, ` : ''}${error.name})`);
  }
  const domains = body?.result?.domains;
  if (status !== 200 || body.success !== true || !Array.isArray(domains)) return unknown(`the widget could not be read (HTTP ${status})`);
  const missing = hosts.filter((host) => !domains.some((domain) => host === domain || host.endsWith(`.${domain}`)));
  if (missing.length) {
    return { ok: false, line: `FAIL [TURNSTILE_HOST_MISSING] ${missing.join(', ')}: add to the hostname list of widget ${sitekey}, or the free-sample form is refused there` };
  }
  return { ok: true, line: `turnstile hosts OK: ${hosts.length} form domains are on the widget list (${hosts.join(', ')})` };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { ok, line } = await checkTurnstileHosts({
    hosts: formHosts(), sitekey: siteKey(), account: process.env.CLOUDFLARE_ACCOUNT_ID, token: process.env.CLOUDFLARE_API_TOKEN,
  });
  console.log(line);
  process.exit(ok ? 0 : 1);
}
