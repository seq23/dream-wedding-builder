import type { DateStorage } from './weddingDate';
export const PLAN_START_KEY = 'dw.plan-started.v1';
const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** The day she began planning toward this wedding date, remembered on the phone. Tasks that were
 * already due on that day are "Start here", not "Catch up": she is not behind on a list she did
 * not have. A new or moved wedding date begins again from today. No date: nothing is stored. */
export function planStartStore(storage: DateStorage) {
  return {
    /** A read that fails throws: what could not be read is never written over. `live()` false means
     * the caller has given up, so nothing is written either. */
    async read(weddingDate: string, today: string, live: () => boolean = () => true): Promise<string> {
      if (!weddingDate) return today;
      const raw = await storage.getItem(PLAN_START_KEY);
      try {
        const saved = JSON.parse(raw ?? 'null');
        if (saved?.date === weddingDate && DAY.test(saved.startedOn) && saved.startedOn <= today) return saved.startedOn;
      } catch { /* damaged: begin again from today */ }
      if (live()) {
        try { await storage.setItem(PLAN_START_KEY, JSON.stringify({ date: weddingDate, startedOn: today })); } catch { /* remembered next time */ }
      }
      return today;
    },
  };
}
