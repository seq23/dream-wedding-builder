import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Search check h5: pull-request checks stay under five minutes. It came back on 2 Jan 2027 when a
// macOS simulator job (about 20 minutes) was added with a pull_request trigger. macOS jobs build or
// drive the app, so they run after merge or by hand.
const dir = join(process.cwd(), '.github', 'workflows');

describe('the merge gate stays fast', () => {
  it('no workflow with a macOS job runs on pull requests', () => {
    const slow = readdirSync(dir).filter((file) => {
      const text = readFileSync(join(dir, file), 'utf8');
      return /^\s*runs-on:\s*macos/m.test(text) && /^\s+pull_request(_target)?:/m.test(text);
    });
    expect(slow).toEqual([]);
  });
});
