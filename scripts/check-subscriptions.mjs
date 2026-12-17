// Exercise the built Nitro server with a loopback-only fake panel. No subscriber data.
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

const ids = ["SyntheticProfileA", "SyntheticProfileB"];
const logs = [];
const counts = { active: 0, closed: 0, invalidHeaders: 0 };
async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return server.address().port;
}
const panel = createServer((req, res) => {
  const [, , , id, type] = req.url.split("/");
  if (
    req.headers.cookie ||
    req.headers.referer ||
    req.headers["x-debug"] ||
    req.headers.authorization !== undefined
  )
    counts.invalidHeaders++;
  res.setHeader("cache-control", "public, max-age=3600");
  res.setHeader("set-cookie", "marker=" + id);
  res.setHeader("x-debug", id);
  res.setHeader("etag", id);
  if (id === "missing" || id === "error") {
    res.writeHead(id === "error" ? 500 : 404);
    res.end(ids[0]);
  } else if (id === "slow") {
    counts.active++;
    res.on("close", () => {
      counts.active--;
      counts.closed++;
    });
    res.write("delayed");
  } else if (id === "oversize" || id === "large") {
    res.end(Buffer.alloc(4194304 + Number(id === "oversize"), 65));
  } else if (type === "info") {
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        response: {
          user: {
            username: id,
            userStatus: "ACTIVE",
            daysLeft: 1,
            expiresAt: "2030-01-01T00:00:00Z",
            trafficUsed: "0 B",
            trafficLimit: "1 GiB",
            trafficUsedBytes: "0",
            trafficLimitBytes: "1073741824",
          },
        },
      }),
    );
  } else {
    res.setHeader("profile-update-interval", "6");
    res.setHeader("content-type", "text/plain");
    res.end(id);
  }
});
const panelPort = await listen(panel);
const reservation = createServer();
const port = await listen(reservation);
await new Promise((resolve) => reservation.close(resolve));
const base = "http://127.0.0.1:" + port;
const app = spawn(process.execPath, [".output/server/index.mjs"], {
  stdio: ["ignore", "pipe", "pipe"],
  env: {
    NODE_ENV: "production",
    HOST: "127.0.0.1",
    PORT: String(port),
    REMNAWAVE_PANEL_URL: "http://127.0.0.1:" + panelPort,
    SUBSCRIPTION_URL: base,
  },
});
for (const stream of [app.stdout, app.stderr])
  stream.on("data", (chunk) => logs.push(chunk.toString()));
async function until(test, maxMs = 3000) {
  const deadline = Date.now() + maxMs;
  while (!(await test())) {
    if (Date.now() >= deadline) throw new Error("Local readiness deadline exceeded");
    await delay(25);
  }
}

async function check(path, status, agent = "Happ/4.0", signal) {
  const response = await fetch(base + path, {
    headers: {
      "user-agent": agent,
      cookie: "synthetic=ignored",
      authorization: "Bearer synthetic-client",
      referer: base + "/" + ids[0],
      "x-debug": ids[1],
    },
    redirect: "manual",
    signal: signal ?? AbortSignal.timeout(15000),
  });
  assert.equal(response.status, status);
  assert.match(response.headers.get("cache-control") ?? "", /\bprivate\b/);
  assert.match(response.headers.get("cache-control") ?? "", /\bno-store\b/);
  assert.equal(response.headers.get("referrer-policy"), "no-referrer");
  assert.equal(response.headers.get("cdn-cache-control"), "no-store");
  for (const key of ["set-cookie", "etag", "x-debug", "report-to"]) {
    assert.equal(response.headers.has(key), false, key);
  }
  return response;
}
try {
  await until(async () => {
    if (app.exitCode !== null) throw new Error("Server failed to start");
    try {
      const r = await fetch(base + "/api/page-config");
      await r.arrayBuffer();
      return r.ok;
    } catch {
      return false;
    }
  }, 15000);
  for (const id of [...ids, ...ids]) {
    const html = await (await check("/" + id, 200, "Mozilla/5.0")).text();
    assert.ok(html.includes('name="referrer"') && html.includes('content="no-referrer"'));
    const info = await (await check("/api/subscription-info?shortUuid=" + id, 200)).json();
    assert.equal(info.username, id);
    for (const suffix of ["", "/raw", "/happ", "/clash", "/singbox"]) {
      const r = await check("/" + id + suffix, 200, suffix === "/raw" ? "Mozilla/5.0" : "Happ/4.0");
      assert.equal(r.headers.get("profile-update-interval"), "6");
      assert.equal(await r.text(), id);
    }
  }
  await check("/api/subscription-info", 400);
  for (const [id, status] of [
    ["missing", 404],
    ["error", 502],
  ]) {
    for (const path of ["/" + id, "/" + id + "/raw", "/api/subscription-info?shortUuid=" + id]) {
      assert.equal((await (await check(path, status)).text()).includes(ids[0]), false);
    }
  }
  assert.equal((await (await check("/large", 200)).arrayBuffer()).byteLength, 4194304);
  await check("/oversize", 502);
  const controllers = Array.from({ length: 8 }, () => new AbortController());
  const pending = controllers.map((c) =>
    check("/slow", 200, "Happ", c.signal).catch((e) => e.name),
  );
  await until(() => counts.active === 8);
  await check("/" + ids[0], 503);
  await check("/api/subscription-info?shortUuid=" + ids[1], 200);
  const started = Date.now();
  controllers.forEach((c) => c.abort());
  await Promise.all(pending);
  await until(() => counts.active === 0, 2500);
  assert.equal(counts.closed, 8);
  const cancellationMs = Date.now() - started;
  const timeout = Date.now();
  await check("/api/subscription-info?shortUuid=slow", 504);
  assert.ok(Date.now() - timeout < 8500);
  await until(() => counts.active === 0);
  await check("/" + ids[1], 200);
  assert.equal(counts.invalidHeaders, 0);
  await delay(100);
  const { checkBrowser } = await import("./check-browser.mjs");
  await checkBrowser(base, ids);
  assert.equal(counts.invalidHeaders, 0);
  const transcript = logs.join("");
  assert.equal(
    ids.some((id) => transcript.includes(id)),
    false,
    "unsafe log output",
  );
  assert.equal(transcript.includes("Bearer synthetic"), false);
  assert.match(transcript, /elapsedMs/);
  console.info(
    "Private responses and recovery verified. Concurrent cancellations (ms)",
    cancellationMs,
  );
} finally {
  if (app.exitCode === null) app.kill("SIGTERM");
  panel.closeAllConnections();
  panel.close();
  if (app.exitCode === null) {
    const grace = setTimeout(() => app.kill("SIGKILL"), 3000);
    grace.unref();
    await once(app, "exit");
    clearTimeout(grace);
  }
}
