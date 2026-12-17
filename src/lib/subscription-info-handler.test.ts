import assert from "node:assert/strict";
import { handleSubscriptionInfo } from "./subscription-info-handler.ts";

const env = {
  REMNAWAVE_PANEL_URL: "https://panel.example",
  REMNAWAVE_API_TOKEN: "test-token",
  SUBSCRIPTION_URL: "https://subs.example",
};
const noFetch: typeof fetch = async () => {
  throw new Error("Upstream must not be called");
};
const missing = await handleSubscriptionInfo(
  new Request("https://subs.example/api/subscription-info"),
  env,
  noFetch,
);
assert.equal(missing.status, 400);
assert.equal((await missing.json()).error, "shortUuid is required");
assert.equal(missing.headers.get("cache-control"), "private, no-store, max-age=0");

const unconfigured = await handleSubscriptionInfo(
  new Request("https://subs.example/api/subscription-info?shortUuid=test"),
  {},
  noFetch,
);
assert.equal(unconfigured.status, 500);
assert.equal((await unconfigured.json()).error, "Subscription service is not configured");

const notFound = await handleSubscriptionInfo(
  new Request("https://subs.example/api/subscription-info?shortUuid=test"),
  env,
  async () => new Response(null, { status: 404 }),
);
assert.equal(notFound.status, 404);
assert.equal(notFound.headers.get("cache-control"), "private, no-store, max-age=0");

let calls = 0;
const valid = await handleSubscriptionInfo(
  new Request("https://subs.example/api/subscription-info?shortUuid=test", {
    headers: { "x-forwarded-for": "192.0.2.1, 192.0.2.2" },
  }),
  env,
  async (url, options) => {
    calls++;
    assert.equal(String(url), "https://panel.example/api/sub/test/info");
    assert.equal(new Headers(options?.headers).get("authorization"), "Bearer test-token");
    assert.equal(new Headers(options?.headers).get("x-remnawave-real-ip"), "127.0.0.1");
    assert.equal(options?.cache, "no-store");
    return Response.json({
      response: {
        user: {
          username: "test",
          userStatus: "ACTIVE",
          daysLeft: 1,
          expiresAt: "2026-11-01T00:00:00Z",
          trafficUsed: "0 B",
          trafficLimit: "1 GiB",
          trafficUsedBytes: "0",
          trafficLimitBytes: "1073741824",
        },
      },
    });
  },
);
assert.equal(calls, 1);
assert.equal(valid.status, 200);
assert.equal(valid.headers.get("cache-control"), "private, no-store, max-age=0");
assert.equal((await valid.json()).status, "ACTIVE");
