// One test per root cause behind the Dec 2026 code-scanning alerts. Each case is one the
// homemade regex or string check got wrong, so each goes red on the old code.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodeEntities, elementTexts, hostIs, jsonLdBlocks, jsonForScript, loadsClarity, scriptElements, visibleText } from '../../scripts/lib/safe-parse.mjs';
import { cloudflareBeacons } from '../../scripts/brand_social/lib.mjs';
// @ts-expect-error plain .mjs module with no type declarations
import { linkbackField } from '../../scripts/entity/entity_watch_lib.mjs';
import { rulesDraft } from '@/lib/ai-draft-rules';
import { parseDraft } from '@/lib/ai-draft';
import { safeEmail } from '@/lib/fulfillment';

describe('HTML is read by a parser, never a tag regex', () => {
  it('a recorder loaded with a single-quoted src is seen; an inert one is not', () => {
    expect(loadsClarity(`<script async src='https://www.clarity.ms/tag/abc'></script>`)).toBe(true);
    expect(loadsClarity('<noscript><script src="https://www.clarity.ms/tag/abc"></script></noscript>')).toBe(false);
    expect(loadsClarity('<template><script src="https://www.clarity.ms/tag/abc"></script></template>')).toBe(false);
    expect(loadsClarity('<!-- <script src="https://www.clarity.ms/tag/abc"></script> -->')).toBe(false);
    expect(loadsClarity('<link rel="preload" href="/assets/clarity-loader.js" as="script">')).toBe(false);
    expect(loadsClarity('<script type="application/ld+json">{"u":"https://www.clarity.ms/tag/abc"}</script>')).toBe(false);
  });

  it('a script closed as </script > ends there, so the text after it is visible', () => {
    expect(visibleText('<p>Tom &amp; Jerry</p><script>var a = 1</script ><p>after</p><style>.x{}</style>')).toBe('Tom & Jerry after');
    expect(elementTexts('<h2>What&#x27;s <em>next</em>?</h2><h2>Two</h2>', 'h2')).toEqual(["What's next ?", 'Two']);
    expect(scriptElements('<script src=/a.js></script>')[0].attrs.src).toBe('/a.js');
  });

  it('a JSON-LD block with an unquoted type is still read, and a lookalike type is not', () => {
    expect(jsonLdBlocks('<script type=application/ld+json>{"@type":"Thing"}</script><script type="application/json">{}</script>')).toEqual(['{"@type":"Thing"}']);
  });

  it('a beacon payload written with decimal entities is still read', () => {
    const html = `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon="{&#34;token&#34;:&#34;abc&#34;}"></script>`;
    expect(cloudflareBeacons(html)).toEqual([{ token: 'abc' }]);
  });
});

describe('entities are decoded once', () => {
  it('&amp;lt; is the text "&lt;", never "<"', () => {
    expect(decodeEntities('&amp;lt;b&amp;gt; &#169; &hellip;')).toBe('&lt;b&gt; © …');
  });
});

describe('hosts are matched exactly or as a dot-suffix, never as a substring', () => {
  it('a look-alike or a query string is not the host', () => {
    expect(hostIs('https://aiweddingplannerfree.com/', 'weddingplannerfree.com')).toBe(false);
    expect(hostIs('https://evil.example/?next=weddingplannerfree.com', 'weddingplannerfree.com')).toBe(false);
    expect(hostIs('https://evilpinterest.com/u', 'pinterest.com')).toBe(false);
    expect(hostIs('not a url', 'pinterest.com')).toBe(false);
    expect(hostIs('https://www.weddingplannerfree.com/guides', 'weddingplannerfree.com')).toBe(true);
    expect(hostIs('https://uk.pinterest.com/u', 'pinterest.com')).toBe(true);
  });

  it('a look-alike profile host is not given the Pinterest field', () => {
    expect(linkbackField('https://notpinterest.com/u')).toBe("the profile's website or links field");
    expect(linkbackField('https://www.pinterest.com/u')).toMatch(/^Pinterest/);
  });
});

describe('JSON written into generated JavaScript cannot close the script', () => {
  it('escapes < > / and the JS line terminators, and still round-trips', () => {
    const value = { a: '</script><script>alert(1)</script>', b: 'x\u2028y\u2029z' };
    const out = jsonForScript(value);
    expect(out).not.toMatch(/[<>\u2028\u2029]|<\//);
    expect(JSON.parse(out)).toEqual(value);
  });
});

describe('untrusted text is read in linear time', () => {
  it('a cut-off answer with a long unclosed list returns at once and keeps its whole pairs', () => {
    const cut = '{"season": "summer", "priorities": [' + '"a"   '.repeat(40);
    const started = Date.now();
    const draft = parseDraft(cut, '2026-11-06');
    expect(Date.now() - started).toBeLessThan(500);
    expect(draft).toMatchObject({ season: 'summer' });
  });

  it('a pathological email returns at once; valid and invalid addresses keep their old answers', () => {
    const started = Date.now();
    expect(safeEmail('a@' + '.'.repeat(60000) + 'x@')).toBeNull();
    expect(Date.now() - started).toBeLessThan(500);
    expect(safeEmail('  Bride@Example.CO ')).toBe('bride@example.co');
    expect(safeEmail('name+tag@mail.example.co.uk')).toBe('name+tag@mail.example.co.uk');
    for (const bad of ['a@b.', 'a@.b', '@b.c', 'a@@b.c', 'a b@c.d', 'ab.c', '', null, 'Bride <a@b.co>', 'a@[127.0.0.1]', 'a@localhost', 'a@b.c', `${'x'.repeat(250)}@b.co`]) expect(safeEmail(bad)).toBeNull();
  });

  it("a two-digit year written '28 is read as 2028", () => {
    expect(rulesDraft("150 guests, late June '28 in Memphis", '2026-11-10').weddingDate).toBe('2028-06-15');
  });
});

describe('the Cloudflare account id is never printed', () => {
  const ID = 'acct/9f8e7d6c5b4a';
  const run = (script: string, response: string, env: Record<string, string>) => {
    const stub = `globalThis.fetch = async () => new Response(${jsonForScript(response)}, { status: ${response.includes('"success":true') ? 200 : 403} });`;
    return spawnSync(process.execPath, ['--import', `data:text/javascript,${encodeURIComponent(stub)}`, script], {
      cwd: process.cwd(), encoding: 'utf8', env: { ...process.env, CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '', CF_ACCOUNT_ID: '', HOME: fs.mkdtempSync(path.join(os.tmpdir(), 'home-')), ...env }
    });
  };

  it('check-live-cron names the endpoint, not the account, when Cloudflare refuses', () => {
    const r = run('scripts/check-live-cron.mjs', JSON.stringify({ success: false, errors: [{ code: 10000, message: 'Authentication error' }] }), { CLOUDFLARE_API_TOKEN: 'test-token', CLOUDFLARE_ACCOUNT_ID: ID });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/live cron: FAIL GET \/accounts\/<id>\/workers\/scripts\/.+\/schedules -> HTTP 403/);
    expect(r.stdout + r.stderr).not.toContain('9f8e7d6c5b4a');
  });

  it('cloudflare:discover prints its receipt and its errors without the account', () => {
    const ok = run('scripts/providers/cloudflare-discover.mjs', JSON.stringify({ success: true, result: [] }), { CLOUDFLARE_API_TOKEN: 'test-token', CF_ACCOUNT_ID: ID });
    expect(ok.status).toBe(0);
    expect(JSON.parse(ok.stdout)).toMatchObject({ pages: [], d1: [] });
    expect(ok.stdout + ok.stderr).not.toContain('9f8e7d6c5b4a');
    const refused = run('scripts/providers/cloudflare-discover.mjs', JSON.stringify({ success: false, errors: [{ code: 10000 }] }), { CLOUDFLARE_API_TOKEN: 'test-token', CF_ACCOUNT_ID: ID });
    expect(refused.status).not.toBe(0);
    expect(refused.stderr).toContain('/accounts/<id>/pages/projects');
    expect(refused.stdout + refused.stderr).not.toContain('9f8e7d6c5b4a');
  });
});
