// TWO PHONES: the gate's clean install (the app deleted with all its data, the build installed), with its own time
// limit and one more go: a new Simulator can be slow over its first install. The time taken is printed either way.
import type { Sim } from '@seq23/device-gate';

const INSTALL_MS = 300_000;

export function cleanInstall(sim: Sim, app: string, name: string, say: (line: string) => void = console.log) {
  const from = Date.now(), took = () => `${Math.round((Date.now() - from) / 1000)}s`;
  sim.terminate(); sim.simctl(['uninstall', sim.udid, sim.ids.bundleId], false);
  for (let go = 1; ; go++) {
    try { sim.simctl(['install', sim.udid, app], true, INSTALL_MS); break; }
    catch (error) {
      say(`phone ${name}: install ${go} failed after ${took()}: ${(error as Error).message}`);
      if (go === 2) throw error;
    }
  }
  say(`phone ${name}: installed in ${took()}`);
}
