// The two automatic repair jobs both push to main. In separate queues they could run at
// the same moment and collide, so they share one queue (GitHub concurrency group).
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const group = (name: string): string => {
  const text = fs.readFileSync(path.resolve(__dirname, '../../.github/workflows', name), 'utf8');
  const found = text.match(/^concurrency:\n(?:\s*#.*\n)*\s+group:\s*(\S+)\n\s+cancel-in-progress:\s*false$/m);
  if (!found) throw new Error(`${name}: no workflow-level concurrency group that queues`);
  return found[1];
};

describe('the automatic repair jobs', () => {
  it('queue behind each other: one group, never cancelling the one that is running', () => {
    expect(group('self-heal.yml')).toBe(group('full-safe-autonomy.yml'));
  });
});
