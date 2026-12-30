export function formHosts(): string[];
export function siteKey(): string | undefined;
export function checkTurnstileHosts(input: {
  hosts: string[];
  sitekey?: string;
  account?: string;
  token?: string;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: boolean; line: string }>;
