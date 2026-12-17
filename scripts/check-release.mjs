import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

export function verifyRelease(dockerfile, workflows) {
  const bases = dockerfile.split("\n").filter((line) => /^\s*FROM\s/i.test(line));
  assert.equal(bases.length, 3);
  assert.equal(new Set(bases.map((line) => line.split(/\s+/)[1])).size, 1);
  for (const base of bases) {
    assert.match(base, /^FROM node:\d+-alpine@sha256:[a-f0-9]{64} AS (deps|build|runtime)$/);
  }
  for (const workflow of workflows) {
    for (const line of workflow.split("\n")) {
      if (/\buses\s*:/.test(line)) {
        assert.match(
          line,
          /^\s*(-\s+)?uses: (?:\.\/\.github\/workflows\/[\w.-]+|[\w.-]+\/[\w./-]+@[0-9a-f]{40})(?:\s*#.*)?$/,
        );
      }
    }
    assert.doesNotMatch(workflow, /pull_request_target/);
    if (/packages:\s*write/.test(workflow)) {
      assert.doesNotMatch(workflow, /pull_request\b/);
      assert.match(workflow, /needs: validate/);
      assert.match(workflow, /github\.ref == 'refs\/heads\/main'/);
    }
  }
}

const root = new URL("../.github/workflows/", import.meta.url);
const workflows = readdirSync(root)
  .filter((name) => /\.ya?ml$/.test(name))
  .map((name) => readFileSync(new URL(name, root), "utf8"));
const dockerfile = readFileSync(new URL("../Dockerfile", import.meta.url), "utf8");
verifyRelease(dockerfile, workflows);
assert.throws(() => verifyRelease(dockerfile.replace(/@sha256:[a-f0-9]{64}/g, ""), workflows));
assert.throws(() => verifyRelease(dockerfile, ["- uses: actions/checkout@main"]));
assert.throws(() =>
  verifyRelease(dockerfile, ["on: pull_request\npermissions:\n  packages: write"]),
);
