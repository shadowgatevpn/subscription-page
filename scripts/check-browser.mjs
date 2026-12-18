import assert from "node:assert/strict";
import { chromium } from "playwright-core";

async function checkLocalFonts(page) {
  const local = await page.evaluate(async () => {
    const hints = document.querySelectorAll('link[rel="preconnect"], link[rel="dns-prefetch"]');
    if ([...hints].some((el) => new URL(el.href).origin !== location.origin)) return false;
    for (const family of ["Geist Variable", "Inter Variable"]) {
      for (const text of ["Subscription", "Подписка"]) {
        const faces = await document.fonts.load(`500 16px "${family}"`, text);
        if (!faces.length || faces.some((face) => face.status !== "loaded")) return false;
      }
    }
    return getComputedStyle(document.body).fontFamily.startsWith('"Geist Variable"');
  });
  assert.equal(local, true, "load local fonts for both alphabets without third-party hints");
}

async function checkRoutingNotice(page) {
  const section = page.getByRole("complementary");
  const details = section.locator("details");
  await section.waitFor({ timeout: 5000 });
  assert.equal(await section.count(), 1);
  assert.equal(await details.evaluate((node) => node.open), false);
  assert.equal(await section.locator("a, img, iframe, script").count(), 0);
  assert.equal(
    await section.evaluate((node) => {
      const link = document.querySelector('a[href^="happ://add/"]');
      return Boolean(link && node.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING);
    }),
    true,
  );
  const summary = section.locator("summary");
  await summary.press("Enter");
  await section.getByRole("list").waitFor({ timeout: 3000 });
  const languages = ["Русский", "English", "Español", "Deutsch"];
  for (const [i, code] of ["ru", "en", "es", "de"].entries()) {
    if (i > 0) {
      const trigger = page
        .locator('button[aria-haspopup="dialog"]')
        .filter({ hasText: languages[i - 1] });
      await trigger.click({ timeout: 3000 });
      await page
        .getByRole("dialog")
        .getByRole("button", { name: new RegExp(languages[i]) })
        .click({ timeout: 3000 });
      await page.getByRole("dialog").waitFor({ state: "detached", timeout: 3000 });
      await page.locator('aside[lang="' + code + '"]').waitFor({ timeout: 3000 });
    }
    const width = [390, 320, 375, 360][i];
    await page.setViewportSize({ width, height: 844 });
    assert.equal(await section.getAttribute("lang"), code);
    assert.equal(await section.getByRole("listitem").count(), 5);
    assert.match(await section.locator(":scope > p").innerText(), /\bIP\b/);
    assert.match(await section.innerText(), /Ozon.*Wildberries/);
    assert.match(await section.innerText(), /URI/);
    assert.equal(await section.evaluate((el) => el.scrollWidth <= el.clientWidth), true);
  }
  await summary.press("Space");
  assert.equal(await details.evaluate((node) => node.open), false);
  await page.setViewportSize({ width: 390, height: 844 });
}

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
        violations.push(contains(req.url()) ? "external with marker" : "external");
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
        if (id === ids[0]) {
          await checkLocalFonts(page);
          await checkRoutingNotice(page);
        }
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
