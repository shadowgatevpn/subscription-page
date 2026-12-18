import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("publish the license for each bundled font and keep Pages free of remote hints", () => {
  for (const family of ["geist", "inter"]) {
    assert.deepEqual(
      readFileSync(`public/licenses/${family}.txt`),
      readFileSync(`node_modules/@fontsource-variable/${family}/LICENSE`),
    );
  }
  for (const path of [
    "src/routes/__root.tsx",
    "src/styles.css",
    "scripts/create-pages-index.mjs",
  ]) {
    assert.doesNotMatch(readFileSync(path, "utf8"), /fonts\.(?:googleapis|gstatic)\.com/i);
  }
});
