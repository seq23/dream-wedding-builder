// Types for scripts/seo/search_loop_week_cap.mjs (tsconfig has allowJs: false).
export const ENGINE_PAGES_PER_WEEK: number;
export function weekStart(now: Date): string;
export function cappedStage(
  wanted: string,
  ledger: { pages?: Array<{ published_at?: string }>; redirected?: Array<{ published_at?: string }> },
  now?: Date,
): string;
