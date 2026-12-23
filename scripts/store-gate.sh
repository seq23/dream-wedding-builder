#!/usr/bin/env bash
# The store build is refused unless its app files are exactly the ones main's last green iPhone test saw.
# `land` tests a change before it merges, but the merge button, a workflow's own merge and a direct push do
# not pass `land`, and main can move after a branch was tested. Anything that cannot be read is a refusal.
# This reads only: it starts no test and no build. Needs a checkout, GH_TOKEN (actions: read), GITHUB_REPOSITORY.
set -uo pipefail
repo="${GITHUB_REPOSITORY:?GITHUB_REPOSITORY is not set}"
gate=.github/workflows/device-gate.yml

refuse() {
  echo "::error::STORE BUILD REFUSED. $1"
  echo "STORE BUILD REFUSED. $1"
  echo "What to do: run the iPhone test on main (gh workflow run device-gate.yml -R $repo --ref main), or wait for the one already running, and start the store build again once it is green."
  exit 1
}

# the gate's own path list at one commit, as git pathspecs
specs_at() {
  git show "$1:$gate" | ruby -ryaml -e '
    y = YAML.load(STDIN.read)
    paths = (y[true] || y["on"])["pull_request"]["paths"]
    abort "no paths" unless paths.is_a?(Array) && !paths.empty?
    paths.each { |p| puts(p.start_with?("!") ? ":(exclude,glob)#{p[1..-1]}" : ":(glob)#{p}") }'
}

runs=$(gh api "repos/$repo/actions/workflows/device-gate.yml/runs?branch=main&status=success&per_page=50" \
  --jq ".workflow_runs[] | select(.head_repository.full_name == \"$repo\" and .event != \"pull_request\") | \"\(.id) \(.head_sha)\"") \
  || refuse "Could not read the iPhone test runs from GitHub."

tested= run=
while read -r id sha; do
  [ -n "$id" ] || continue
  # only the job that joins EVERY group counts: a one-group or mutation run has no successful `gate / merge`
  ok=$(gh api "repos/$repo/actions/runs/$id/jobs?filter=latest&per_page=100" \
    --jq '[.jobs[] | select(.name == "gate / merge" and .conclusion == "success")] | length') \
    || refuse "Could not read the jobs of iPhone test run $id."
  case "$ok" in
    0) continue ;;
    [1-9]*) tested=$sha run=$id; break ;;
    *) refuse "Could not read the jobs of iPhone test run $id." ;;
  esac
done <<<"$runs"
[ -n "$tested" ] || refuse "No green iPhone test of the whole app was found on main."

git cat-file -e "$tested^{commit}" 2>/dev/null \
  || git fetch -q --no-tags --depth=1 origin "$tested" \
  || refuse "Could not fetch the tested commit $tested."

changed=
for rev in HEAD "$tested"; do   # both lists: a path dropped from the list is still compared
  specs=$(specs_at "$rev") || refuse "Could not read the app file list in $gate at $rev."
  args=()
  while IFS= read -r s; do args+=("$s"); done <<<"$specs"
  out=$(git diff --name-only --no-renames "$tested" HEAD -- "${args[@]}") || refuse "Could not compare with the tested commit $tested."
  changed="$changed$out"$'\n'
done
changed=$(printf '%s' "$changed" | sed '/^$/d' | sort -u)

if [ -n "$changed" ]; then
  echo "App files that changed since the last green iPhone test on main (commit ${tested:0:8}, run $run):"
  printf '%s\n' "$changed" | sed 's/^/  /' | sed -n '1,40p'
  refuse "The app changed since main's last green iPhone test."
fi
echo "iPhone test covers this build: its app files are the same as in ${tested:0:8}, tested green by https://github.com/$repo/actions/runs/$run"
