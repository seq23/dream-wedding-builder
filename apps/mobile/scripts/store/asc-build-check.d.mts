export function judge(
  read: { ok: boolean; builds?: { attributes?: { version?: string; processingState?: string } }[] } | null,
  buildNumber: string,
): 'valid' | 'processing' | 'invalid' | 'missing' | 'unknown';
