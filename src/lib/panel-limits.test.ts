import assert from "node:assert/strict";
import { createPanelClient } from "./panel-request.ts";

const url = new URL("https://upstream.example.invalid/api/sub/test");
const limits = {
  profile: { concurrency: 2, bytes: 128, timeoutMs: 65 },
  info: { concurrency: 1, bytes: 32, timeoutMs: 40 },
};
const panel = createPanelClient(limits);
function send(fetcher: typeof fetch, signal?: AbortSignal, kind: "profile" | "info" = "profile") {
  return panel(
    kind,
    new Request("https://subs.example.invalid/", { signal }),
    url,
    new Headers(),
    fetcher,
  );
}
const ok: typeof fetch = async () => new Response(new Uint8Array(128));
const pending: typeof fetch = (_, opts) =>
  new Promise((_, reject) => {
    opts?.signal?.addEventListener("abort", () => reject(new Error("cancelled")), { once: true });
  });

const stop = new AbortController();
const a = send(pending, stop.signal);
const b = send(pending);
assert.equal((await send(ok)).status, 503);
assert.equal((await send(async () => new Response("info"), undefined, "info")).status, 200);
stop.abort();
assert.equal((await a).status, 499);
assert.equal((await send(ok)).status, 200);
assert.equal((await b).status, 504);
assert.equal((await send(ok)).status, 200);
const never = new AbortController();
never.abort();
let calls = 0;
assert.equal(
  (
    await send(async () => {
      calls++;
      return new Response();
    }, never.signal)
  ).status,
  499,
);
assert.equal(calls, 0);
for (const length of ["300", null]) {
  let cancelled = false;
  const response = await send(
    async () =>
      new Response(
        new ReadableStream({
          start(c) {
            c.enqueue(new Uint8Array(80));
            c.enqueue(new Uint8Array(49));
          },
          cancel() {
            cancelled = true;
          },
        }),
        { headers: length ? { "content-length": length } : {} },
      ),
  );
  assert.equal(response.status, 502);
  assert.ok(cancelled);
}
let cancelled = false;
const stalled = await send(
  async () =>
    new Response(
      new ReadableStream({
        start(c) {
          c.enqueue(new Uint8Array(10));
        },
        cancel() {
          cancelled = true;
        },
      }),
    ),
);
assert.equal(stalled.status, 504);
assert.equal(cancelled, true);
assert.equal((await send(ok, undefined, "info")).status, 502);
assert.equal((await send(ok)).status, 200);
assert.equal(
  (
    await send(async () => {
      throw new Error("test");
    })
  ).status,
  502,
);
assert.equal((await send(ok)).status, 200);
