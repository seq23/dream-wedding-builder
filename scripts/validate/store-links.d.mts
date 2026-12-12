export interface StoreLinkResult { checked: string[]; hidden: string[]; failures: { store: string; problems: string[] }[] }
export function checkStoreLinks(config: unknown, fetchImpl?: typeof fetch): Promise<StoreLinkResult>;
export function verdict(result: StoreLinkResult): { ok: boolean; line: string };
