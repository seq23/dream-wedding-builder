// Types for scripts/validators/app_ask_contract.mjs (tsconfig has allowJs: false).
export const ASK_HOST: string;
export interface AskFacts {
  hasMain: boolean;
  top: number | null;
  end: number | null;
  rival: number | null;
  topShare: number | null;
  firstShare: number | null;
}
export function askFacts(html: string): AskFacts;
export function checkAsk(pathname: string, html: string, excluded: Record<string, string>): { failures: string[]; notes: string[]; facts: AskFacts };
export function askTally(): {
  add(pathname: string, facts: AskFacts, excluded: Record<string, string>): void;
  failure(): string | null;
  summary(): string;
};
