import { progressStore } from '../planTasks';
import type { DateStorage } from '../weddingDate';
import type { SharedPlan } from './session';

/** A share that ends on a refund leaves this phone's own ticks and added tasks as they were in the shared
 * plan. The paid list itself is not copied: what the phone may open is still the purchase's say. */
export async function keepInPersonalPlan(storage: DateStorage, plan: SharedPlan) {
  await progressStore(storage).update(progress => {
    const done = { ...progress.done };
    for (const [key, tick] of Object.entries(plan.ticks)) {
      if (tick.done) done[key] = new Date(tick.at).toISOString();
      else delete done[key];
    }
    const custom = new Map(progress.custom.map(task => [task.id, task]));
    for (const [id, row] of Object.entries(plan.custom ?? {})) {
      if (row.value) custom.set(id, row.value);
      else custom.delete(id);
    }
    return { ...progress, custom: [...custom.values()], done };
  });
}
