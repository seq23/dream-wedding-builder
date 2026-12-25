// Types for staging-proof.mjs (plain ESM so Node runs it; tsconfig has allowJs: false).
export type ProofLine = { name: string; state: 'PROVEN' | 'NEEDS KEY' | 'FAILED'; detail: string };

export const JOB_NAMES: string[];
export function jobsToken(secret: string): string;
export function markTestSql(run: string): string;
export function prove(
  env: Record<string, string | undefined>,
  options?: {
    base?: string;
    fetchImpl?: typeof fetch;
    smokeImpl?: (...args: never[]) => Promise<{ ok: boolean; checks: { name: string; ok: boolean; detail: string }[] }>;
    mark?: (run: string) => unknown;
    run?: string;
    waitMs?: number;
  }
): Promise<ProofLine[]>;
export function exitCode(lines: { state: string }[]): number;
