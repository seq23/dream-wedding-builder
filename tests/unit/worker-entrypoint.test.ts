import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { forwardsFetch } from '../../scripts/validate-worker-entrypoint.mjs';

const worker = readFileSync('worker.ts', 'utf8');
const changed = (from: string, to: string) => {
  const next = worker.replace(from, to);
  expect(next).not.toBe(worker);
  return next;
};

describe('the worker may answer early only for the two staging cases', () => {
  it('passes the real worker', () => {
    expect(forwardsFetch(worker)).toBe(true);
  });

  it('refuses any other early return', () => {
    const early = "if (request.url.endsWith('/x')) return new Response('no');\n    if (request.url.includes('utm_source='))";
    expect(forwardsFetch(changed("if (request.url.includes('utm_source='))", early))).toBe(false);
  });

  it('refuses the timed-jobs answer without its staging check', () => {
    const open = changed('if (isStagingJobsRequest(request, env as unknown as StagingJobsEnv)) {', "if (request.method === 'POST') {");
    expect(forwardsFetch(open)).toBe(false);
  });
});
