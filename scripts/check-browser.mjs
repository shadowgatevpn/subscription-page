import assert from "node:assert/strict";
import { chromium } from "playwright-core";

// Use a fresh browser context. Never navigate to an external site or launch a VPN client.
export async function checkBrowser(base, ids) {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN || "/usr/bin/google-chrome",
    headless: true,
    args: ["--disable-background-networking"],
  });
  const errors = [];
  const violations = [];
  const markers = [...ids, "SyntheticQueryCanary"];
  const contains = (text) => markers.some((m) => text.includes(m));
  try {
    const context = await browser.newContext({
      serviceWorkers: "block",
      userAgent:
        "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36",
      viewport: { width: 390, height: 844 },
    });
    await context.route("**/*", async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      if (contains(req.headers().referer ?? "")) violations.push("referer");
      if (contains(req.postData() ?? "")) violations.push("body");
      if (url.origin !== base) {
        if (contains(req.url())) violations.push("external");
        return route.abort();
      }
      if (
        !req.isNavigationRequest() &&
        url.pathname !== "/api/subscription-info" &&
        contains(req.url())
      ) {
        violations.push("auxiliary");
      }
      return route.continue();
    });
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(String(error)));
    page.on("console", (event) => errors.push(event.text()));
    const events = [];
    await page.exposeFunction("recordSubscriptionEvent", (type) => events.push(type));
    await page.addInitScript(() => {
      window.addEventListener("message", (ev) => {
        if (ev.data) void window.recordSubscriptionEvent(JSON.stringify(ev.data));
      });
      window.addEventListener(
        "click",
        (ev) => {
          const link = ev.target.closest("a")?.getAttribute("href");
          if (link?.startsWith("happ://")) {
            ev.preventDefault();
            window.selectedProfile = decodeURIComponent(link.slice("happ://add/".length));
          }
        },
        true,
      );
    });
    for (const id of [...ids, "missing", "error"]) {
      const expected = ids.includes(id) ? 200 : id === "missing" ? 404 : 502;
      const card = page.waitForResponse(
        (response) => new URL(response.url()).pathname === "/api/subscription-info",
        { timeout: 10000 },
      );
      await page.goto(base + "/" + id + "?from=SyntheticQueryCanary", {
        waitUntil: "domcontentloaded",
      });
      assert.equal((await card).status(), expected);
      if (expected === 200) {
        await page.getByRole("button", { name: "Happ", exact: true }).click({ timeout: 5000 });
        await page.waitForFunction(
          () => document.querySelector('a[href^="happ://add/"]'),
          undefined,
          { timeout: 5000 },
        );
        await page.locator('a[href^="happ://add/"]').first().click({ timeout: 5000 });
        assert.equal(await page.evaluate(() => window.selectedProfile), base + "/" + id);
        await page.evaluate(() => {
          window.dispatchEvent(
            new ErrorEvent("error", { message: location.href, error: new Error(location.href) }),
          );
        });
      } else if (expected === 404) {
        await page.getByRole("heading", { name: "404" }).waitFor({ timeout: 5000 });
      } else {
        await page
          .getByText(/Не удалось получить данные|Failed to load data/)
          .first()
          .waitFor({ timeout: 5000 });
      }
      await page.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
      );
    }
    assert.equal(events.some(contains), false, "personal marker in browser message");
    assert.equal(errors.some(contains), false, "personal marker in browser diagnostics");
    assert.deepEqual(violations, []);
  } finally {
    await browser.close();
  }
}
