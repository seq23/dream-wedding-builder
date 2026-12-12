/** Native storage may never settle. Late refresh results cannot replace the
 * editor after the timeout, and callers can show a way back to the plan. */
// A cold first open (fresh install: storage and the sharing session start up together) can miss one read,
// so a tab reads once more before it says it could not load (device gate, 12 Dec 2026: failed on a clean
// state, then passed; the Plan tab did the same on its first open).
export async function boundedRead<T>(read: () => Promise<T>, timeoutMs = 10000, tries = 2): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        Promise.resolve().then(read),
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(Error('READ_TIMEOUT')), timeoutMs); }),
      ]);
    } catch (e) {
      if (attempt >= tries) throw e;
    } finally { clearTimeout(timer); }
  }
}
