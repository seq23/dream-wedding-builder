"""Undo each D8 fix in turn and run its test; every one must go red. Writes each file back from the saved text."""
import pathlib
import subprocess

root = pathlib.Path.cwd()
TEST = 'tests/unit/share-proof.test.ts'


def run(args):
    return subprocess.run(['npx', 'vitest', 'run', *args], capture_output=True, text=True, cwd=root)


def mutate(name, rel, old, new, only):
    path = root / rel
    saved = path.read_text()
    if saved.count(old) != 1:
        print(f'MUTATION NOT APPLIED: {name}', flush=True)
        return
    path.write_text(saved.replace(old, new))
    try:
        r = run([TEST, '-t', only])
        lines = [l.strip() for l in (r.stdout + r.stderr).split('\n') if l.strip().startswith(('×', 'FAIL', 'Tests '))]
        print(f'MUTATION {name}: {"RED" if r.returncode else "STILL GREEN"}', flush=True)
        for line in lines[-4:]:
            print('   ', line[:200])
    finally:
        path.write_text(saved)


green = run([TEST, 'tests/unit/plan-share.test.ts', '--reporter=dot'])
print('BASE', 'exit', green.returncode)
print('\n'.join((green.stdout + green.stderr).strip().split('\n')[-8:]))

PLAN = 'lib/plan-share.ts'
mutate('M1 hashes never moved', PLAN, 'for (const [old, current] of proof.renamed) await', 'for (const [old, current] of []) await', 'keeps the share with its owner')
mutate('M2 renewal compares the stored old hash', PLAN, 'proof.renamed.get(stored) ?? stored', 'stored', 'keeps the share with its owner')
mutate('M3 old hashes never computed', 'lib/share-proof.ts', 'if (previous) proof.renamed.set', 'if (!previous) proof.renamed.set', 'one live share per purchase')
mutate('M4 the move reaches other buyers', PLAN, 'WHERE purchase_hash = ?2', 'WHERE purchase_hash = ?2 OR 1', 'nobody else')
mutate('M5 invite again leaves the old share', 'lib/share-proof.ts', 'if (previous) proof.renamed.set', 'if (!previous) proof.renamed.set', 'ends the old link')
mutate('M6 refunded share survives the replacement', PLAN, 'proof.renamed.get(stored) ?? stored', 'stored', 'refunded share')
