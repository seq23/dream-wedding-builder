// The owner's stop switch in Boss OS for this site's partner links. Boss OS answers
// { v: 1, post, held }; post false = release nothing. No answer, an error or any
// other shape is "unreadable", which shows no link either.
export const SWITCH_URL = 'https://boss.sequoiataylor.com/api/public/posting/dream-wedding-affiliate-links';
export const TIMEOUT_MS = 3000;

export type SwitchState = 'on' | 'held' | 'unreadable';

export async function readSwitch(fetchImpl: typeof fetch = fetch, timeoutMs = TIMEOUT_MS): Promise<SwitchState> {
  try {
    const res = await fetchImpl(SWITCH_URL, { signal: AbortSignal.timeout(timeoutMs), cache: 'no-store' });
    if (!res.ok) return 'unreadable';
    const answer = (await res.json()) as { v?: unknown; post?: unknown; held?: unknown } | null;
    if (answer?.v !== 1 || typeof answer.post !== 'boolean' || !Array.isArray(answer.held)) return 'unreadable';
    return answer.post ? 'on' : 'held';
  } catch {
    return 'unreadable';
  }
}
