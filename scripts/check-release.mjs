import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

export function verifyRelease(dockerfile, workflows) {
  const bases = dockerfile.split("\n").filter((line) => /^\s*FROM\s/i.test(line));
  assert.equal(bases.pop(), "FROM scratch AS runtime");
  assert.equal(bases.length, 3);
  assert.match(dockerfile, /^COPY --from=runtime-files \/ \/$/m);
  assert.match(dockerfile, /^USER node$/m);
  assert.equal(new Set(bases.map((line) => line.split(/\s+/)[1])).size, 1);
  for (const base of bases) {
    assert.match(base, /^FROM node:\d+-alpine@sha256:[a-f0-9]{64} AS (deps|build|runtime-files)$/);
  }
  const files = dockerfile.split(" AS runtime-files\n")[1]?.split("\nFROM scratch")[0];
  assert.ok(files);
  const patches = files.split("\n").filter((line) => /^\s*ADD\b/i.test(line));
  const names = ["busybox", "busybox-binsh", "ssl_client"].map((name) => name + "-1.38.0-r13.apk");
  assert.equal(patches.length, names.length);
  for (const [i, line] of patches.entries()) {
    const [add, checksum, url, dest, ...extra] = line.split(/\s+/);
    assert.equal(add, "ADD");
    assert.match(checksum, /^--checksum=sha256:[a-f0-9]{64}$/);
    assert.equal(url, "https://dl-cdn.alpinelinux.org/alpine/v3.25/main/x86_64/" + names[i]);
    assert.equal(dest, "/tmp/alpine-fixes/" + names[i]);
    assert.equal(extra.length, 0);
  }
  assert.equal(new Set(patches.map((line) => line.split(" ")[1])).size, names.length);
  assert.match(
    files,
    /^RUN --network=none apk --no-network add \/tmp\/alpine-fixes\/\*\.apk && rm -rf \/tmp\/alpine-fixes$/m,
  );
  assert.doesNotMatch(files, /--allow-untrusted/);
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
      assert.match(workflow, /aquasec\/trivy:[0-9.]+@sha256:[a-f0-9]{64}\b/);
      assert.match(
        workflow,
        /generator=docker\/buildkit-syft-scanner:stable-1@sha256:[a-f0-9]{64}\b/,
      );
      assert.match(workflow, /push-by-digest=true,name-canonical=true,push=true/);
      const gate = workflow.indexOf("--severity HIGH,CRITICAL --exit-code 1");
      assert.ok(gate > 0 && workflow.indexOf("docker buildx imagetools create") > gate);
      assert.doesNotMatch(workflow, /continue-on-error|^\s*push: true$/m);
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
const release = workflows.find((workflow) => workflow.includes("packages: write"));
assert.throws(() => verifyRelease(dockerfile, [release.replace("--exit-code 1", "--exit-code 0")]));
assert.throws(() => verifyRelease(dockerfile, [release.replace(/@sha256:[0-9a-f]{64}/g, "")]));
assert.throws(() =>
  verifyRelease(dockerfile.replace("FROM scratch", "FROM node:latest"), workflows),
);
assert.throws(() =>
  verifyRelease(dockerfile.replace(/--checksum=sha256:[a-f0-9]{64} /, ""), workflows),
);
assert.throws(() =>
  verifyRelease(dockerfile.replace("1.38.0-r13.apk", "1.38.0-r9.apk"), workflows),
);
assert.throws(() =>
  verifyRelease(dockerfile.replace("apk --no-network", "apk --allow-untrusted"), workflows),
);
