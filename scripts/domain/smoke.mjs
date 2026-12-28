// Isolated UI test. Only serves the compiled bundle and in-memory fixtures.
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const root = "http://127.0.0.1:45676/speakup-test";
const assets = Object.fromEntries(
  await Promise.all(
    ["preview.js", "preview.css"].map(async (file) => [
      file,
      await readFile(".local/domain-package/" + file),
    ]),
  ),
);
const browser = await chromium.launch({
  channel: process.env.PW_CHANNEL || "chrome",
  headless: true,
});
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.setDefaultTimeout(6000);
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 90)));
  await page.route("**/*", async (r) => {
    const url = r.request().url();
    if (!url.startsWith(root + "/")) {
      errors.push("Outside the test prefix");
      return r.abort();
    }
    const path = url.slice(root.length + 1);
    if (Object.hasOwn(assets, path))
      return r.fulfill({
        body: assets[path],
        contentType: path.endsWith(".js") ? "text/javascript" : "text/css",
      });
    if (path.includes("/api/")) {
      const form = new URLSearchParams(r.request().postData() || "");
      if (
        !form.has("payload") ||
        !r
          .request()
          .headers()
          ["content-type"]?.startsWith("application/x-www-form-urlencoded")
      )
        errors.push("Invalid preview form encoding");
      const op = path.split("/").pop();
      if (op === "me")
        return r.fulfill({ status: 401, json: { error: "Signed out" } });
      if (op === "email-mode") return r.fulfill({ json: { personal: true } });
      if (op === "challenge") {
        const { email } = JSON.parse(form.get("payload"));
        return r.fulfill({
          json: {
            requested: true,
            testCode: "12345678",
            delivery: email.endsWith(".invalid") ? "resend-test" : "email",
          },
        });
      }
      if (op === "site")
        return r.fulfill({
          json: {
            name: "ABC Holdings",
            config: {
              languages: ["en"],
              categories: ["Theft"],
              fields: [],
              identity: "Optional",
              color: "#6240dd",
            },
          },
        });
      return r.fulfill({ json: [] });
    }
    return r.fulfill({
      contentType: "text/html",
      body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/speakup-test/preview.css"><div id="app"></div><script src="/speakup-test/preview.js"></script>',
    });
  });
  await page.goto(root + "/");
  await page.getByText("Choose a workspace").waitFor();
  assert.equal(
    await page
      .getByText(
        /Test password|Lock preview|Test accounts|Fictional data only|ABC Holdings/,
      )
      .count(),
    0,
  );
  assert.equal(
    await page.evaluate(() => document.body.scrollWidth <= innerWidth),
    true,
  );
  await page.getByRole("link", { name: /Company.*Sign in/ }).click();
  await page.getByLabel("Company site address").fill("abc-holdings");
  await page.getByLabel("Work email").fill("owner@abc-holdings.invalid");
  await page.getByRole("button", { name: "Request code" }).click();
  await page.getByText("Check the verified test inbox").waitFor();
  assert.equal(await page.getByText("12345678").count(), 0);
  assert.equal(await page.getByText("Copy command").count(), 0);
  await page.getByRole("button", { name: "Change details or resend" }).click();
  await page.getByLabel("Work email").fill("intake@abc-holdings.invalid");
  await page.getByRole("button", { name: "Request code" }).click();
  await page.getByText("Check the verified test inbox").waitFor();
  assert.equal(await page.locator("code").count(), 0);
  assert.equal(await page.getByText("Copy command").count(), 0);
  await page.getByRole("button", { name: "Change details or resend" }).click();
  await page.getByLabel("Work email").fill("member+qa@example.com");
  await page.getByRole("button", { name: "Request code" }).click();
  await page.getByText("Check your email", { exact: true }).waitFor();
  await page.getByText("member+qa@example.com", { exact: true }).waitFor();
  assert.equal(
    await page
      .getByText(/12345678|Copy command|verified test inbox|PowerShell/)
      .count(),
    0,
  );
  assert.equal(await page.locator("code").count(), 0);
  await page.goto(root + "/intalent");
  await page.getByRole("heading", { name: "Platform sign in" }).waitFor();
  await page.getByLabel("Work email").fill("platform@platform.invalid");
  await page.getByRole("button", { name: "Request code" }).click();
  await page.getByText("Check the verified test inbox").waitFor();
  assert.equal(await page.getByText("12345678").count(), 0);
  assert.equal(await page.locator("code").count(), 0);
  await page.goto(root + "/report");
  await page.getByLabel("Company site address").fill("sample-site");
  await page.getByLabel("Form address (optional)").fill("safety");
  await page.getByRole("button", { name: "Open reporting form" }).click();
  await page.waitForURL(root + "/report/sample-site/form/safety");
  await page.getByRole("button", { name: "Submit a report" }).waitFor();
  await page.goto(root + "/report/abc-holdings");
  await page.getByRole("button", { name: "Submit a report" }).waitFor();
  await page.goto(root + "/company/register");
  await page.getByLabel("Company legal name").waitFor();
  await page.getByLabel("Administrator email").waitFor();
  await page.getByText(/Gmail, Outlook/).waitFor();
  assert.equal(
    await page.locator('[name="plan"],.testbar,.sandbox').count(),
    0,
  );
  await page.goto(root + "/website");
  await page
    .getByText("Create a workspace", { exact: true })
    .first()
    .waitFor({ state: "attached" });
  for (const link of await page
    .locator("a")
    .evaluateAll((links) => links.map((l) => l.href)))
    assert.ok(link.startsWith(root + "/"));
  assert.deepEqual(errors, []);
  console.log(
    "Preview UI passed: direct entry, company and operations email prompts, reporting and marketing.",
  );
} finally {
  await browser.close();
}
