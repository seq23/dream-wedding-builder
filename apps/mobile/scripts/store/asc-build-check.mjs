// After the iOS store build uploads its .ipa, this reads App Store Connect until that build number
// is processed. It never decides from the upload command alone: the job goes green only when Apple
// itself lists the build as VALID. Read-only (GET requests); the key comes from the environment.
//
// Usage: ASC_KEY_PATH=… ASC_KEY_ID=… ASC_ISSUER_ID=… node asc-build-check.mjs <ascAppId> <buildNumber>
import crypto from 'node:crypto';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

/**
 * One reading of the builds App Store Connect lists for a build number.
 * A failed read is "unknown", never "valid".
 * @param {{ ok: boolean, builds?: { attributes?: { version?: string, processingState?: string } }[] }} read
 * @param {string} buildNumber
 * @returns {'valid' | 'processing' | 'invalid' | 'missing' | 'unknown'}
 */
export function judge(read, buildNumber) {
  if (!read || !read.ok || !Array.isArray(read.builds)) return 'unknown';
  const mine = read.builds.filter((b) => String(b?.attributes?.version ?? '') === String(buildNumber));
  if (mine.length === 0) return 'missing';
  const states = mine.map((b) => b.attributes?.processingState);
  if (states.some((s) => s === 'INVALID' || s === 'FAILED')) return 'invalid';
  if (states.includes('VALID')) return 'valid';
  return 'processing';
}

function token(keyId, issuer, p8) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: 'ES256', kid: keyId, typ: 'JWT' });
  const body = b64({ iss: issuer, iat: now, exp: now + 900, aud: 'appstoreconnect-v1' });
  const sig = crypto.sign('sha256', Buffer.from(`${head}.${body}`), { key: p8, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  return `${head}.${body}.${sig}`;
}

async function read(appId, buildNumber, auth) {
  try {
    const url = `https://api.appstoreconnect.apple.com/v1/builds?filter[app]=${appId}&filter[version]=${encodeURIComponent(buildNumber)}&limit=5`;
    const r = await fetch(url, { headers: { authorization: `Bearer ${auth()}` } });
    if (!r.ok) return { ok: false, status: r.status };
    return { ok: true, builds: (await r.json()).data };
  } catch (e) {
    return { ok: false, status: String(e?.message ?? e) };
  }
}

async function main() {
  const [appId, buildNumber] = process.argv.slice(2);
  const { ASC_KEY_PATH, ASC_KEY_ID, ASC_ISSUER_ID } = process.env;
  if (!appId || !/^\d+$/.test(buildNumber ?? '')) { console.log('NAMED STOP [ASC_CHECK_USAGE] need <ascAppId> <buildNumber>'); process.exit(2); }
  if (!ASC_KEY_PATH || !ASC_KEY_ID || !ASC_ISSUER_ID) { console.log('NAMED STOP [ASC_KEY_MISSING] ASC_KEY_PATH / ASC_KEY_ID / ASC_ISSUER_ID'); process.exit(1); }
  const p8 = fs.readFileSync(ASC_KEY_PATH, 'utf8');
  const auth = () => token(ASC_KEY_ID, ASC_ISSUER_ID, p8);
  const minutes = Number(process.env.ASC_CHECK_MINUTES ?? 40);
  const until = Date.now() + minutes * 60_000;
  let last = 'unknown';
  while (Date.now() < until) {
    last = judge(await read(appId, buildNumber, auth), buildNumber);
    if (last === 'valid') { console.log(`OUTPUT ios-store-build: build ${buildNumber} is VALID in App Store Connect (TestFlight)`); return; }
    if (last === 'invalid') { console.log(`NAMED STOP [ASC_BUILD_INVALID] Apple rejected build ${buildNumber} in processing; read the email App Store Connect sent`); process.exit(1); }
    console.log(`build ${buildNumber}: ${last}`);
    await new Promise((r) => setTimeout(r, 60_000));
  }
  console.log(`NAMED STOP [ASC_NOT_VALID] build ${buildNumber} was still "${last}" after ${minutes} min: uploaded or not, it is not proven`);
  process.exit(1);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((e) => { console.log(`NAMED STOP [ASC_CHECK_CRASHED] ${e?.message ?? e}`); process.exit(1); });
}
