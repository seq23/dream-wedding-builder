// TWO PHONES: the Simulators the walk runs on (run.sh). A Simulator that has just "finished booting" can still leave
// simctl hanging for minutes: in gate run 53178027594 the install timed out in walk after walk and the app was never
// judged, on the same runner image and Xcode as the green runs. So a phone reaches the walk only once it answers.
//
//   tsx scripts/two-phones/phones.ts up <file>     two new iPhone Simulators, booted one at a time; writes their ids
//   tsx scripts/two-phones/phones.ts down <file>   shuts those two down and restarts CoreSimulatorService
//
// Exit 0: done. 2: could not (run.sh counts it as a walk that could not be made).
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { pause, run } from '@seq23/device-gate';

const BOOT_MS = 15 * 60_000;
const ANSWER_MS = Number(process.env.TWO_PHONES_ANSWER_MS ?? 20 * 60_000);
/** One simctl call and one screen read, each: a settled Simulator takes a second or two. */
const QUICK_MS = 30_000;
const BETWEEN_MS = Number(process.env.TWO_PHONES_BETWEEN_MS ?? 15_000);

const [verb, file] = process.argv.slice(2);

function stop(message: string): never { console.log(`NAMED STOP [TWO_PHONES_PHONE_NOT_READY] ${message}`); process.exit(2); }
function simctl(args: string[], timeout = 120_000) {
  const r = run('xcrun', ['simctl', ...args], { timeout });
  if (r.status !== 0) stop(`simctl ${args[0]} failed (${r.status}): ${(r.err || r.out).trim().slice(0, 300)}`);
  return r.out;
}
const seconds = (from: number) => Math.round((Date.now() - from) / 1000);

/** Twice in a row, and quickly: simctl lists the apps and AXe reads the home screen (Safari is in its dock). */
function answers(udid: string, name: string) {
  const from = Date.now();
  for (let good = 0; good < 2;) {
    if (Date.now() - from > ANSWER_MS) stop(`phone ${name} booted but did not answer in ${seconds(from)}s`);
    let t = Date.now();
    const apps = run('xcrun', ['simctl', 'listapps', udid], { timeout: QUICK_MS }).status === 0;
    const appsTook = seconds(t);
    t = Date.now();
    const screen = run('axe', ['describe-ui', '--udid', udid], { timeout: QUICK_MS });
    const home = screen.status === 0 && screen.out.includes('"Safari"');
    console.log(`phone ${name}: simctl ${apps ? 'answered' : 'did not answer'} (${appsTook}s), home screen ${home ? 'read' : 'not read'} (${seconds(t)}s)`);
    good = apps && home ? good + 1 : 0;
    if (good < 2) pause(BETWEEN_MS);
  }
  console.log(`phone ${name}: ready after ${seconds(from)}s`);
}

function up(list: string) {
  const all = JSON.parse(simctl(['list', 'devices', 'available', '-j'])).devices as Record<string, { name: string; deviceTypeIdentifier: string }[]>;
  const picked = Object.keys(all).filter(runtime => runtime.includes('iOS')).sort()
    .flatMap(runtime => all[runtime]!.filter(d => /^iPhone [0-9]+( Pro)?$/.test(d.name)).map(d => ({ ...d, runtime })))
    .slice(-2);
  if (picked.length < 2) stop('two iPhone Simulators are needed');
  const udids: string[] = [];
  picked.forEach((d, i) => {
    const name = i === 0 ? 'A' : 'B';
    const udid = simctl(['create', `two-phones ${name}`, d.deviceTypeIdentifier, d.runtime]).trim();
    udids.push(udid);
    writeFileSync(list, `${udids.join('\n')}\n`);
    console.log(`phone ${name}: a new ${d.name}, ${d.runtime.split('.').pop()}`);
    const t = Date.now();
    simctl(['boot', udid], 300_000);
    simctl(['bootstatus', udid, '-b'], BOOT_MS);
    console.log(`phone ${name}: booted in ${seconds(t)}s`);
    answers(udid, name);
    simctl(['spawn', udid, 'defaults', 'write', '-g', 'AppleLanguages', '-array', 'en']);
    simctl(['spawn', udid, 'defaults', 'write', '-g', 'AppleLocale', 'en_US']);
  });
  // Booting B loads the Mac again, so A must still answer.
  answers(udids[0]!, 'A');
}

function down(list: string) {
  const udids = existsSync(list) ? readFileSync(list, 'utf8').split('\n').filter(Boolean) : [];
  for (const udid of udids) console.log(`shut down ${udid}: ${run('xcrun', ['simctl', 'shutdown', udid], { timeout: 120_000 }).status === 0 ? 'done' : 'no answer'}`);
  run('killall', ['-9', 'com.apple.CoreSimulator.CoreSimulatorService'], { timeout: 30_000 });
  simctl(['list', 'devices', 'available'], 300_000);
  console.log('CoreSimulatorService restarted');
}

if ((verb !== 'up' && verb !== 'down') || !file) { console.error('usage: phones.ts up|down <file>'); process.exit(2); }
if (verb === 'up') up(file); else down(file);
