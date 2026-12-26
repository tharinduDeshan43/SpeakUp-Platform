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
      if (op === "challenge")
        return r.fulfill({ json: { requested: true, testCode: "12345678" } });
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
    await page.evaluate(() => document.body.scrollWidth <= innerWidth),
    true,
  );
  await page.getByRole("link", { name: /Company.*Sign in/ }).click();
  await page.getByLabel("Company site address").fill("abc-holdings");
  await page.getByLabel("Work email").fill("owner@abc-holdings.invalid");
  await page.getByRole("button", { name: "Request code" }).click();
  assert.equal(await page.locator("code").innerText(), "12345678");
  assert.equal(await page.getByText("Copy command").count(), 0);
  await page.goto(root + "/intalent");
  await page.getByRole("heading", { name: "Platform sign in" }).waitFor();
  await page.goto(root + "/report/abc-holdings");
  await page.getByRole("button", { name: "Submit a report" }).waitFor();
  await page.goto(root + "/website");
  await page
    .getByText("Start free trial")
    .first()
    .waitFor({ state: "attached" });
  for (const link of await page
    .locator("a")
    .evaluateAll((links) => links.map((l) => l.href)))
    assert.ok(link.startsWith(root + "/"));
  assert.deepEqual(errors, []);
  console.log(
    "Private preview UI passed: mobile, company, test mailbox, operations, reporting and marketing links.",
  );
} finally {
  await browser.close();
}
