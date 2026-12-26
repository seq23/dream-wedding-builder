/** How often an open phone asks the other one's changes: once a minute for the first five minutes, then
 * every five. A change made here goes five seconds after the last tap. Each request counts against the
 * server's shared daily limit, and the short interval also retries after connectivity returns, without an
 * account, analytics or a network-status permission. Never overlaps requests. */
export const EDIT_MS = 5000, QUICK_MS = 60000, QUICK_FOR_MS = 300000, CALM_MS = 300000;
export function sharingLifecycle(sync: () => Promise<void>, later: (run: () => void, ms: number) => () => void, now: () => number = Date.now) {
  let running = false, stopped = false, opened = now();
  let cancelNext = () => {}, cancelEdit = () => {};
  const refresh = async () => {
    if (running || stopped) return;
    running = true;
    try { await sync(); } catch { /* runtime retains the problem for the sharing screen */ }
    finally { running = false; }
  };
  const schedule = () => {
    cancelNext();
    if (stopped) return;
    cancelNext = later(() => { void refresh(); schedule(); }, now() - opened < QUICK_FOR_MS ? QUICK_MS : CALM_MS);
  };
  // A sync already running may have read the plan before this change: wait for it, then send.
  const sendEdit = () => { if (running) cancelEdit = later(sendEdit, EDIT_MS); else void refresh(); };
  schedule();
  void refresh();
  return {
    /** The app came back to the front: that counts as opening it. */
    foreground() { opened = now(); schedule(); return refresh(); },
    changed() { if (stopped) return; cancelEdit(); cancelEdit = later(sendEdit, EDIT_MS); },
    stop() { stopped = true; cancelNext(); cancelEdit(); },
  };
}
