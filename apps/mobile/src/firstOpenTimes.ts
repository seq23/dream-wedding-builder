/** How long each read of an opening took, so a slow one explains itself. Read names, milliseconds and
 * the number of second tries, nothing else: never plan contents, a name or a date. A read missing
 * from the line never answered. */
export const FIRST_OPEN_KEY = 'dw.first-open.ms.v1';

export function openTimes(now: () => number = Date.now) {
  const ms: Record<string, number> = {};
  let retries = 0, done = false;
  return {
    async time<T>(name: string, read: () => Promise<T>): Promise<T> {
      const label = retries ? `${name}.retry` : name, started = now();
      const value = await read();
      ms[label] = now() - started;
      return value;
    },
    retried() { retries++; },
    /** One line per run of the app. `storage` is null when the opening failed: nothing is written
     * while a read may still be unanswered. */
    async record(storage: { setItem(key: string, value: string): Promise<unknown> } | null, log: (line: string) => void = console.log) {
      if (done) return;
      done = storage !== null;
      const line = JSON.stringify({ ...ms, retries });
      log(`first-open ms ${line}`);
      try { await storage?.setItem(FIRST_OPEN_KEY, line); } catch { /* a timing note is never worth an error */ }
    },
  };
}
export const firstOpen = openTimes();
