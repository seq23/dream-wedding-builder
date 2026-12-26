// The two-phone tests talk to the REAL sharing server (lib/plan-share.ts) over a real SQLite database with every
// migration applied. Only the purchase provider is a stand-in. Not a test file itself (no .unit in the name).
import { join } from 'node:path';
import { planShare } from '../../../lib/plan-share';
import { anon, purchase, revenueCat, shareDb, shareEnv } from '../../../tests/helpers/share-env';

export { anon, purchase };

export function shareServer() {
  // shareDb reads migrations/ from the repo root; the app's tests run from apps/mobile.
  const home = process.cwd();
  process.chdir(join(import.meta.dirname, '../../..'));
  const { raw, db } = shareDb();
  process.chdir(home);
  const rc = revenueCat();
  rc.buyers.set(anon(1), [purchase(1)]);
  rc.buyers.set(anon(2), [purchase(2)]);
  const env = shareEnv(db);
  const calls: string[] = [];
  let dated = false, offline = false, outage = false, conflict = false, conflictOnce = false, failReads = 0, clock = Date.now();
  const transport: typeof fetch = async (input, init) => {
    calls.push(`${init?.method} ${String(input)}`);
    if (offline) throw Error('No connection');
    if (outage) return Response.json({}, { status: 503 });
    if (init?.method === 'GET' && failReads > 0) { failReads--; throw Error('No connection'); }
    // Another phone saved in between: the server's own revision check answers 409.
    if (init?.method === 'PUT' && (conflict || conflictOnce)) { conflictOnce = false; raw.exec('UPDATE app_plan_shares SET revision = revision + 1'); }
    const answer = await planShare(new Request(String(input), init), env, rc.upstream, clock);
    // Cloudflare puts the time on every answer; the phones correct their own clocks by it. Off unless
    // a test asks, so tests that count their own small stamps keep doing so.
    if (dated) answer.headers.set('date', new Date(clock).toUTCString());
    return answer;
  };
  return {
    transport, calls, rc,
    dated: () => { dated = true; },
    rows: () => raw.prepare('SELECT id, ciphertext, revision FROM app_plan_shares ORDER BY id').all() as { id: string; ciphertext: string; revision: number }[],
    offline: (v: boolean) => { offline = v; }, outage: (v: boolean) => { outage = v; }, conflict: (v: boolean) => { conflict = v; },
    failNextRead: () => { failReads = 1; },
    conflictNextWrite: () => { conflictOnce = true; },
    later: (ms: number) => { clock += ms; },
  };
}
