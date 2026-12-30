import { describe, expect, it } from 'vitest';
import { TURNSTILE_SITE_KEY } from '../../lib/turnstile';
import { checkTurnstileHosts, formHosts, siteKey } from '../../scripts/validate/turnstile-hosts.mjs';

const hosts = ['weddingplannerfree.com', 'weddingbudgetspreadsheet.com'];
const reply = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;
const listed = (domains: unknown) => reply(200, { success: true, result: { domains } });
const check = (fetchImpl: typeof fetch, extra: Record<string, unknown> = {}) =>
  checkTurnstileHosts({ hosts, sitekey: 'k', account: 'a', token: 't', fetchImpl, ...extra });

describe('the free-sample form domains are on the Turnstile hostname list', () => {
  it('reads the four selling domains and the key the form renders with', () => {
    expect(formHosts()).toEqual([
      'weddingplannerfree.com', 'weddingbudgetspreadsheet.com', 'weddingtimelinetemplate.com', 'weddingseatingchartmaker.com',
    ]);
    expect(siteKey()).toBe(TURNSTILE_SITE_KEY);
  });

  it('passes only when every domain is listed, a listed parent covering its subdomain', async () => {
    expect((await check(listed(hosts))).ok).toBe(true);
    expect((await check(listed(['example.com']), { hosts: ['www.example.com'] })).ok).toBe(true);
    expect((await check(listed(['example.com']), { hosts: ['notexample.com'] })).ok).toBe(false);
  });

  it('fails and names the domain that is missing', async () => {
    const result = await check(listed(['weddingplannerfree.com', 'notweddingbudgetspreadsheet.com']));
    expect(result.ok).toBe(false);
    expect(result.line).toContain('TURNSTILE_HOST_MISSING] weddingbudgetspreadsheet.com');
  });

  it('is unknown, never a pass, when the list cannot be read', async () => {
    const down = (async () => { throw new TypeError('offline'); }) as typeof fetch;
    const results = await Promise.all([
      check(listed(hosts), { token: undefined }),
      check(listed(hosts), { account: '' }),
      check(listed(hosts), { sitekey: undefined }),
      check(listed(hosts), { hosts: [] }),
      check(down),
      check(reply(403, { success: false, errors: [{ message: 'Authentication error' }] })),
      check(reply(500, { success: true, result: { domains: hosts } })),
      check(listed(undefined)),
      check((async () => new Response('<html>', { status: 200 })) as typeof fetch),
    ]);
    for (const result of results) {
      expect(result.ok).toBe(false);
      expect(result.line).toContain('TURNSTILE_HOSTS_UNKNOWN');
    }
  });
});
