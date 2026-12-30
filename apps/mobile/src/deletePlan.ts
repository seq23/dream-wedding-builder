// Explicit content keys: never erase store receipts or paid-event history.
export const planContentKeys = [
  'dw.sharing.session.v1', 'dw.sharing.pending-join.v1', 'dw.sharing.owner-plan.v1', 'dw.sharing.payments.v1', 'dw.sharing.week.v1', 'dw.sharing.error.v1', 'dw.sharing.ended.v1',
  'dw.billing.downloads.v1', 'dw.event-name.v1', 'dw.new-event-name.v1',
  'dw.billing.active-event.v1', 'dw.week.v1', 'dw.week.preview.v1', 'dw.wedding-date.v1', 'dw-plan-progress',
  'dw.planning-details.v1', 'dw.ai-signups.v1', 'dw.ai-marketing.v1',
  'dw.payments.v1', 'dw.payments.preview.v1', 'dw.reminders.error.v1', 'dw.plan-started.v1',
  // The saved journey (typed wish, town, guests, budget, tradition, colours, AI answer, picks), the
  // after-wedding ticks, the reminder choice, the rating-ask state and the sharing actor id: all of
  // them are things the app kept about this plan (promise audit, 27 Nov 2026).
  'dw.journey.v1', 'dw.after-wedding.kept.v1', 'dw.reminders.choice.v1', 'dw.rating.v1', 'dw.sharing.actor.v1', 'dw.first-open.ms.v1',
];

/** Kept on purpose: paid-event history (so purchases can be restored) and the random installation
 * number (docs/APP_MEASUREMENT.md: it survives a delete so a new plan cannot count twice). */
export const keptKeys = ['dw.billing.events.v1', 'dw.metrics.installation.v1', 'dw.metrics.reached.v1',
  // A Stop the server has not confirmed yet: deleting it would leave the shared copy online for good.
  'dw.sharing.pending-stop.v1', 'dw.sharing.unreadable-stops.v1'];

/** The files kept about a plan: purchased files and the copies of her photos. The web preview keeps neither
 *  (expo-file-system throws there, which once failed the whole delete). */
export async function removePlanFiles(os: string, archives: { clear(): Promise<void> }, photos: { clear(): Promise<void> }) {
  if (os === 'web') return;
  await archives.clear();
  await photos.clear();
}

export async function deleteLocalPlan(
  storage: { removeMany(keys: string[]): Promise<void> },
  stopReminders: () => Promise<void>,
  drainProgress: () => Promise<unknown>,
  removeArchives: () => Promise<void> = async () => {},
  endSharing: () => Promise<boolean> = async () => true,
  anyway = false,
): Promise<boolean> {
  // The inviting phone ends the share first, so the partner's phone does not keep
  // the paid plan. If the server has not confirmed it, nothing is deleted and the
  // person is told: they can try again, or delete anyway (the pending stop is kept
  // and retried).
  if (!(await endSharing().catch(() => false)) && !anyway) return false;
  // A cancellation failure must stay visible; do not claim deletion succeeded.
  await stopReminders();
  await drainProgress();
  await removeArchives();
  await storage.removeMany(planContentKeys);
  return true;
}
