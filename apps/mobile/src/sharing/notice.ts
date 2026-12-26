/** Words this app (or the server's named refusal) wrote for the person. Only these may reach a screen or
 * be stored: any other error can quote what was being read, including what someone typed. */
export class SharingNotice extends Error {}
export const SYNC_PROBLEM = 'Could not sync. Your changes are saved on this phone.';
export const sharingProblem = (error: unknown, fallback: string = SYNC_PROBLEM): string =>
  error instanceof SharingNotice ? error.message : fallback;
