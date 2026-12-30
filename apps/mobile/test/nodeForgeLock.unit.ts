import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("the mobile lockfile resolves node-forge to a patched release", () => {
  const packages = JSON.parse(readFileSync(new URL("../package-lock.json", import.meta.url), "utf8")).packages;
  const copies = Object.entries<{ version: string }>(packages)
    .filter(([path]) => path.endsWith("/node-forge"));
  assert.ok(copies.length > 0, "Expected to examine node-forge in the lockfile");
  for (const [path, { version }] of copies) {
    const release = /^(\d+)\.(\d+)\.\d+$/.exec(version);
    assert.ok(release, `${path}: expected a stable release, got ${version}`);
    const major = Number(release[1]);
    const minor = Number(release[2]);
    assert.ok(major > 1 || (major === 1 && minor >= 5), `${path}: ${version} is below 1.5.0`);
  }
});
