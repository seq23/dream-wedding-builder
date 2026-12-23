import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Owner ruling 23 Dec 2026: at most 3 new pages a week across the four wedding domains.
// The search engine has no weekly cap, only cap.max_per_day, so the week is capped by the
// days the caller workflow lets it publish. This test works out each day's stage from the
// workflow's own expression and adds the authority lane's weekly pages on top.
const WEEKLY_LIMIT = 3;

const workflow = readFileSync('.github/workflows/search-loop.yml', 'utf8');
const config = JSON.parse(readFileSync('search-loop.config.json', 'utf8'));
const policy = JSON.parse(readFileSync('data/cadence/policy.json', 'utf8'));

const crons = [...workflow.matchAll(/^\s*- cron: "([^"]*)"/gm)].map((m) => m[1]);
const expression = workflow.match(/^\s*stage: \$\{\{(.+)\}\}\s*$/m)?.[1];

// GitHub's &&, || and == give the same answers as JavaScript for these strings.
function stageFor(event: string, schedule = '', input = ''): string {
  if (!expression) throw new Error('the workflow has no stage expression');
  const run = new Function('github', 'inputs', `return (${expression});`);
  return run({ event_name: event, event: { schedule } }, { stage: input });
}

// One run a day per entry. Anything else (ranges, steps, lists of hours) is refused, not guessed.
function weekdays(cron: string): number[] {
  const match = cron.match(/^\d+ \d+ \* \* (\*|[0-6](?:,[0-6])*)$/);
  if (!match) throw new Error(`cannot count the days of "${cron}"`);
  return match[1] === '*' ? [0, 1, 2, 3, 4, 5, 6] : match[1].split(',').map(Number);
}

const week = crons.flatMap((cron) => weekdays(cron).map((day) => ({ day, stage: stageFor('schedule', cron) })));

describe('new wedding pages stay at 3 a week or fewer', () => {
  it('runs every day of the week exactly once', () => {
    expect(week.map((run) => run.day).sort()).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it('counts the search pages and the authority lane together', () => {
    const publishDays = week.filter((run) => run.stage !== 'check').length;
    expect(publishDays).toBeGreaterThan(0);
    expect(config.cap.max_per_day).toBeGreaterThan(0);
    expect(policy.new_pages_per_week).toBeGreaterThanOrEqual(0);
    expect(publishDays * config.cap.max_per_day + policy.new_pages_per_week).toBeLessThanOrEqual(WEEKLY_LIMIT);
  });

  it('only checks when someone runs it by hand without naming a stage', () => {
    expect(stageFor('workflow_dispatch')).toBe('check');
    expect(workflow).toMatch(/^\s*default: check\s*$/m);
  });

  it('keeps the pull request check and a named stage as they were', () => {
    expect(stageFor('pull_request')).toBe('validate');
    expect(stageFor('workflow_dispatch', '', 'find')).toBe('find');
  });
});
