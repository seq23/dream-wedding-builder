#!/usr/bin/env bash
# Proves scripts/store-gate.sh refuses a store build of an app the iPhone test has not seen. GitHub is a stub.
set -uo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "${tmp:?}"' EXIT
pass=0 fail=0
ok() { pass=$((pass+1)); echo "ok   $1"; }
no() { fail=$((fail+1)); echo "FAIL $1"; sed 's/^/     /' "$tmp/out" 2>/dev/null; }

mkdir "$tmp/bin"
cat > "$tmp/bin/gh" <<'STUB'
#!/usr/bin/env bash
# gh api <path> --jq <expr>: answer from a fixture file, filtered by the real jq
case "$2" in
  */workflows/device-gate.yml/runs*) f="$STUB/runs.json" ;;
  */actions/runs/*/jobs*) id=${2#*actions/runs/}; f="$STUB/jobs-${id%%/*}.json" ;;
  *) exit 1 ;;
esac
[ -f "$f" ] || { echo "HTTP 502" >&2; exit 1; }
jq -r "$4" "$f"
STUB
chmod +x "$tmp/bin/gh"

app=$(ruby -ryaml -e 'y = YAML.load_file(ARGV[0]); p = (y[true] || y["on"])["pull_request"]["paths"].find { |x| x.end_with?("/**") }; puts p.sub("**", "zz-screen.txt")' "$root/.github/workflows/device-gate.yml") || exit 1
g() { git -C "$tmp/repo" -c user.name=t -c user.email=t@example.invalid -c commit.gpgsign=false -c core.hooksPath=/dev/null "$@"; }
save() { mkdir -p "$(dirname "$tmp/repo/$1")"; echo "$2" > "$tmp/repo/$1"; g add -A; g commit -qm "$2"; g rev-parse HEAD; }
new() {
  rm -rf "${tmp:?}/repo" "${tmp:?}/stub"; mkdir -p "$tmp/repo/.github/workflows" "$tmp/stub"
  git -C "$tmp/repo" init -q; cp "$root/.github/workflows/device-gate.yml" "$tmp/repo/.github/workflows/"
  A=$(save "$app" one)
}
runs() { # "id sha [repo] [event]" per argument, newest first
  for r in "$@"; do set -- $r; printf '{"id":%s,"head_sha":"%s","head_repository":{"full_name":"%s"},"event":"%s"}\n' "$1" "$2" "${3:-seq23/x}" "${4:-push}"; done | jq -s '{workflow_runs: .}' > "$tmp/stub/runs.json"
}
jobs_of() { printf '{"jobs":[{"name":"gate / group (a)","conclusion":"success"},{"name":"gate / merge","conclusion":"%s"}]}' "$2" > "$tmp/stub/jobs-$1.json"; }
gate() { (cd "$tmp/repo" && PATH="$tmp/bin:$PATH" STUB="$tmp/stub" GITHUB_REPOSITORY=seq23/x bash "$root/scripts/store-gate.sh") > "$tmp/out" 2>&1; }
allows() { if gate; then ok "$1"; else no "$1"; fi; }
refuses() { if ! gate && grep -q 'STORE BUILD REFUSED' "$tmp/out" && grep -qF -- "$2" "$tmp/out"; then ok "$1"; else no "$1"; fi; }

new; runs "1 $A"; jobs_of 1 success
allows "the tested commit itself may be built"
save docs/note.md two >/dev/null
allows "a change outside the app's file list may be built"
save "$app" changed >/dev/null
refuses "an app file changed since the green test" "$app"
save "$app" one >/dev/null
allows "a change that was reverted leaves the tested app"
new; runs "1 $A"; jobs_of 1 success; g mv "$app" moved.txt; g commit -qm moved
refuses "a file moved out of the app" "$app"
new; runs
refuses "no green test at all" "No green iPhone test"
B=$(save "$app" two); runs "2 $B" "1 $A"; jobs_of 2 skipped; jobs_of 1 success
refuses "a run without the merge job does not count; the older green one does" "$app"
runs "2 $B seq23/x workflow_dispatch" "1 $A"; jobs_of 2 success
allows "a green hand-started run on main counts"
runs "2 $B someone/fork" "1 $A"
refuses "another repository's run does not count" "$app"
runs "2 $B seq23/x pull_request" "1 $A"
refuses "a pull request's run does not count" "$app"
new
refuses "the run list cannot be read" "Could not read the iPhone test runs"
runs "1 $A"
refuses "the jobs of a run cannot be read" "Could not read the jobs"
runs "1 0000000000000000000000000000000000000000"; jobs_of 1 success
refuses "the tested commit cannot be fetched" "Could not fetch"
new; echo 'on: {workflow_dispatch: {}}' > "$tmp/repo/.github/workflows/device-gate.yml"; g commit -qam nolist; runs "1 $A"; jobs_of 1 success
refuses "the app file list cannot be read" "Could not read the app file list"

# the wiring: nothing in the store build runs unless the check passed
if ruby -ryaml -e '
  y = YAML.load_file(ARGV[0]); jobs = y["jobs"]; t = jobs.fetch("tested")
  bad = []
  bad << "tested does not run the script" unless t["steps"].any? { |s| s["run"].to_s.strip == "bash scripts/store-gate.sh" }
  bad << "tested has no actions: read" unless t.dig("permissions", "actions") == "read"
  bad << "tested may fail quietly" if t["continue-on-error"] || t["if"] || t["steps"].any? { |s| s["continue-on-error"] || s["if"] }
  bad << "tested needs a Mac or the store environment" if t["environment"] || t["runs-on"] !~ /ubuntu/
  jobs.each { |n, j| next if n == "tested"; bad << "#{n} does not wait for tested" unless Array(j["needs"]).include?("tested"); bad << "#{n} runs even when the check refused" if j["if"].to_s =~ /always|failure|cancelled/ }
  abort bad.join("; ") unless bad.empty?' "$root/.github/workflows/ios-store-build.yml" > "$tmp/out" 2>&1
then ok "the store build waits for the check"; else no "the store build waits for the check"; fi

echo "$pass passed, $fail failed"
[ "$fail" -eq 0 ]
