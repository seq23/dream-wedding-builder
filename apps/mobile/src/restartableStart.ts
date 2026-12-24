/** One start-up shared by every caller, which a caller that waited too long may start again.
 *
 * `start` calls `beforeWrite()` right before it writes. Once it has, it is left to finish (starting a
 * second one then could write the same thing twice). A start that was given up on may not write, and
 * its answer is never handed out: everyone waiting gets the newest start's answer. A failed start is
 * forgotten, so the next caller starts again. */
export function restartableStart<T>(start: (beforeWrite: () => void) => Promise<T>) {
  let shared: Promise<T> | undefined;
  let settle: { resolve(value: T): void; reject(error: unknown): void } | undefined;
  let run = 0, writing = false;
  function attempt() {
    const mine = ++run;
    writing = false;
    start(() => { if (mine !== run) throw Error('START_DROPPED'); writing = true; }).then(
      value => { if (mine === run) { settle?.resolve(value); settle = undefined; } },
      error => { if (mine === run) { settle?.reject(error); settle = undefined; shared = undefined; } });
  }
  return {
    get(): Promise<T> {
      if (!shared) { shared = new Promise<T>((resolve, reject) => { settle = { resolve, reject }; }); attempt(); }
      return shared;
    },
    /** Start again only while unanswered and nothing has been written yet. */
    restart() { if (settle && !writing) attempt(); },
  };
}
