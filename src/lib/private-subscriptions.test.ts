import assert from "node:assert/strict";
import { handleSubscriptionInfo } from "./subscription-info-handler.ts";
import { handleSubscriptionPassthrough } from "./subscription-passthrough.ts";

const env = {
  REMNAWAVE_PANEL_URL: "https://panel.example.invalid",
  REMNAWAVE_API_TOKEN: "synthetic-service",
};
const canaries = ["DemoSubscriberA", "DemoSubscriberB"];
const captured: string[] = [];
const log = (...args: unknown[]) => captured.push(JSON.stringify(args));
const original = { info: console.info, error: console.error, warn: console.warn };
console.info = console.warn = console.error = log;

function checkPrivate(r: Response) {
  assert.match(r.headers.get("cache-control") ?? "", /\bprivate\b/);
  assert.match(r.headers.get("cache-control") ?? "", /\bno-store\b/);
  assert.equal(r.headers.get("referrer-policy"), "no-referrer");
  assert.equal(r.headers.get("cdn-cache-control"), "no-store");
  for (const name of ["set-cookie", "etag", "report-to", "location", "x-debug", "last-modified"]) {
    assert.equal(r.headers.get(name), null, name);
  }
}

const sensitive = {
  cookie: "session=DemoSubscriberA",
  referer: "https://subs.example.invalid/DemoSubscriberB",
  origin: "https://example.invalid",
  authorization: "Bearer DemoSubscriberA",
  "x-debug": "DemoSubscriberB",
  "x-remnawave-real-ip": "203.0.113.72",
  "x-forwarded-for": "203.0.113.71",
  "x-real-ip": "203.0.113.73",
};
const reply: typeof fetch = async (input, init) => {
  const headers = new Headers(init?.headers);
  assert.equal(init?.cache, "no-store");
  assert.equal(init?.redirect, "manual");
  assert.equal(headers.get("authorization"), "Bearer synthetic-service");
  assert.equal(headers.get("x-remnawave-real-ip"), "127.0.0.1");
  for (const key of ["cookie", "referer", "origin", "x-debug", "x-forwarded-for", "x-real-ip"]) {
    assert.equal(headers.has(key), false, key);
  }
  assert.equal(headers.get("x-hwid"), "syntheticdevice");
  const id = new URL(String(input)).pathname.split("/")[3];
  return new Response(id, {
    headers: {
      "cache-control": "public,max-age=86400",
      "cdn-cache-control": "public",
      "content-type": "text/plain",
      "profile-title": "fixture",
      "profile-update-interval": "6",
      "subscription-userinfo": "upload=1; download=2; total=5",
      "x-hwid-active": "true",
      "x-debug": id,
      etag: id,
      "set-cookie": "other=" + id,
      "report-to": id,
      "last-modified": "Wed, 21 Oct 2015 07:28:00 GMT",
    },
  });
};

try {
  for (const id of [...canaries, ...canaries.reverse()]) {
    const req = (suffix = "") =>
      new Request("https://subs.example.invalid/" + id + suffix, {
        headers: { ...sensitive, "user-agent": "Happ/4.0", "x-hwid": "syntheticdevice" },
      });
    for (const path of ["", "/raw", "/clash", "/singbox", "/happ"]) {
      const r = await handleSubscriptionPassthrough(req(path), env, reply);
      assert.ok(r);
      assert.equal(r.status, 200);
      checkPrivate(r);
      assert.equal(await r.text(), id);
      assert.equal(r.headers.get("profile-update-interval"), "6");
      assert.equal(r.headers.get("x-hwid-active"), "true");
      assert.ok(r.headers.has("subscription-userinfo"));
    }
    for (const suffix of ["/info", "/INFO", "/%69nfo", "/%2fother"]) {
      const result = await handleSubscriptionPassthrough(req(suffix), env, async () => {
        throw new Error("unexpected panel call");
      });
      assert.equal(result?.status, 400);
      checkPrivate(result!);
    }
    const card = new Request("https://subs.example.invalid/api/subscription-info?shortUuid=" + id, {
      headers: sensitive,
    });
    for (const status of [301, 302, 401, 403, 404, 429, 500, 503]) {
      const failure = async () => new Response(id, { status, headers: { location: "/" + id } });
      for (const r of [
        await handleSubscriptionPassthrough(req(), env, failure),
        await handleSubscriptionInfo(card, env, failure),
      ]) {
        assert.ok(r);
        checkPrivate(r);
        assert.ok(r.status >= 400 && r.status < 600);
        assert.equal((await r.text()).includes(id), false);
      }
    }
    for (const failure of [
      async () => {
        throw new Error(id);
      },
      async () => new Response(id, { headers: { "content-type": "text/html" } }),
    ]) {
      for (const r of [
        await handleSubscriptionPassthrough(req(), env, failure),
        await handleSubscriptionInfo(card, env, failure),
      ]) {
        assert.ok(r);
        checkPrivate(r);
        assert.equal(r.status, 502);
        assert.equal((await r.text()).includes(id), false);
      }
    }
    const missing = await handleSubscriptionPassthrough(req(), {}, reply);
    assert.ok(missing);
    checkPrivate(missing);
    assert.equal(missing.status, 500);
  }
  assert.ok(captured.length);
  for (const line of captured) {
    for (const value of [...canaries, "session=", "synthetic-service", "example.invalid"]) {
      assert.equal(line.includes(value), false);
    }
    assert.ok(line.includes("elapsedMs"));
  }
} finally {
  Object.assign(console, original);
}
