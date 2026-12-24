"""Undo each D5 guard in turn and run its test; every one must go red. Writes each file back from the saved text."""
import pathlib
import subprocess

root = pathlib.Path.cwd()
TEST = 'tests/unit/staging-proof.test.ts'


def mutate(name, rel, old, new, only, test=TEST):
    path = root / rel
    saved = path.read_text()
    if saved.count(old) != 1:
        print(f'MUTATION NOT APPLIED: {name} ({saved.count(old)} matches)', flush=True)
        return
    path.write_text(saved.replace(old, new))
    try:
        r = subprocess.run(['npx', 'vitest', 'run', test, '-t', only], capture_output=True, text=True, cwd=root)
        lines = [l.strip() for l in (r.stdout + r.stderr).split('\n') if l.strip().startswith(('×', 'FAIL', 'Tests '))]
        print(f'MUTATION {name}: {"RED" if r.returncode else "STILL GREEN"}', flush=True)
        for line in lines[-3:]:
            print('   ', line[:200])
    finally:
        path.write_text(saved)


R = 'lib/resend.ts'
J = 'lib/staging-jobs.ts'
P = 'scripts/deploy/staging-proof.mjs'
mutate('S1 staging emails anyone', R, "|| recipients.some((r) => String(r).trim().toLowerCase() !== inbox)", "", 'refuses')
mutate('S2 staging subject not marked', R, "subject: `TEST: ${String(message.subject ?? '')}`", "subject: String(message.subject ?? '')", 'sends to the test inbox only')
mutate('S3 guard switched off', R, "!== 'staging') return", "!== 'never') return", 'refuses')
mutate('S4 a stopped job passes the run', J, "const ok = jobs.every(j => j.ok);", "const ok = true;", 'fails the run when a job stops')
mutate('S5 a silent job counts as run', J, "ok: found?.ok === true", "ok: found?.ok !== false", 'never passes a job that did not report')
mutate('S6 the jobs door exists in production', J, "env.APP_ENV === 'staging' && new URL", "new URL", 'does not exist in production')
mutate('S7 a missing key exits 0', P, "lines.some((l) => l.state !== 'PROVEN') ? 2 : 0", "false ? 2 : 0", 'asks for keys')
mutate('S8 any host is asked', P, "const host = stagingBase(base);", "const host = stagingBase(base) ?? base;", 'asks nothing of any host')
V = 'scripts/validate-worker-entrypoint.mjs'
W = 'tests/unit/worker-entrypoint.test.ts'
mutate('S9 jobs answer not allowed', V, "if \\(isStagingJobsRequest", "if \\(never", 'passes the real worker', W)
mutate('S10 any one-line early return allowed', V, ".replace(/\\n\\s*if \\(stop\\) return stagingStopResponse\\(stop\\);/, '')", ".replace(/\\n\\s*if \\([^\\n]*\\) return [^\\n]*;/g, '')", 'refuses any other early return', W)
mutate('S11 jobs answer allowed under any check', V, "if \\(isStagingJobsRequest\\(request, env as unknown as StagingJobsEnv\\)\\) \\{", "if \\([^\\n]*\\) \\{", 'without its staging check', W)
