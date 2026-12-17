import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { renderSubscription } from "./private-render.ts";

const captured: string[] = [];
const original = console.error;
console.error = (...args: unknown[]) => {
  captured.push(JSON.stringify(args));
};
try {
  for (const id of ["DemoSubscriberA", "DemoSubscriberB"]) {
    const value = "https://subs.example.invalid/" + id + "?shortUuid=" + id;
    for (const handler of [
      async () => {
        throw new Error(value);
      },
      async () => new Response(value, { status: 500 }),
      async () =>
        Response.json({ message: "HTTPError", unhandled: true, url: value }, { status: 500 }),
    ]) {
      const response = await renderSubscription(handler);
      assert.equal(response.status, 500);
      assert.match(response.headers.get("cache-control") ?? "", /private, no-store/);
      assert.equal(response.headers.get("referrer-policy"), "no-referrer");
      assert.equal((await response.text()).includes(id), false);
    }
    const page = await renderSubscription(
      async () => new Response("safe", { headers: { "cache-control": "public", etag: id } }),
    );
    assert.equal(page.headers.get("etag"), null);
    assert.equal(page.headers.get("referrer-policy"), "no-referrer");
    assert.match(page.headers.get("cache-control") ?? "", /private, no-store/);
    assert.equal(await page.text(), "safe");
    assert.equal(captured.join().includes(id), false);
  }
  assert.equal(captured.length, 6);
  for (const entry of captured) {
    const event = JSON.parse(JSON.parse(entry)[0]);
    assert.deepEqual(Object.keys(event).sort(), ["event", "route", "time"]);
    assert.equal(event.event, "render_error");
    assert.ok(event.time > 0);
  }
  const root = readFileSync(new URL("../routes/__root.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(root, /reportLovableError|captureException|console\.error\(error/);
  assert.match(root, /name: "referrer", content: "no-referrer"/);
} finally {
  console.error = original;
}
