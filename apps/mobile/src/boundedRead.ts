/** Native storage may never settle. Late refresh results cannot replace the
 * editor after the timeout, and callers can show a way back to the plan. */
// A cold first open (fresh install: storage and the sharing session start up together) can miss one read,
// so a tab reads once more before it says it could not load (device gate, 12 Dec 2026: failed on a clean
// state, then passed; the Plan tab did the same on its first open).
// The first try is short, so one stuck call costs seconds; the second is long, so a slow phone still
// opens (slowest first opening measured 24 Dec 2026 on the iPhone check: 34.2 s, cause not proven).
export const READ_LIMITS: readonly number[] = [3_000, 40_000];

/** `live()` turns false once a try is given up on: a read that writes must ask it first. */
export async function boundedRead<T>(read: (live: () => boolean) => Promise<T>, limits: readonly number[] = READ_LIMITS, beforeRetry?: () => void): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let live = true;
    try {
      return await Promise.race([
        Promise.resolve().then(() => read(() => live)),
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(Error('READ_TIMEOUT')), limits[attempt]); }),
      ]);
    } catch (e) {
      live = false;
      if (attempt >= limits.length - 1) throw e;
      beforeRetry?.();
    } finally { clearTimeout(timer); }
  }
}
