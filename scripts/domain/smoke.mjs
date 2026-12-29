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
  let uploadChecked = false;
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
      if (
        path === "report/api/mail" &&
        r.request().headers()["content-type"] === "application/json"
      ) {
        const json = r.request().postData() || "";
        const body = JSON.parse(json);
        if (
          body.action !== "upload" ||
          json.includes("sample.jpg") ||
          Buffer.from(body.base64, "base64").length !== 5242880 ||
          Buffer.byteLength(json) > 7340032
        )
          errors.push("Upload size or action mismatch");
        uploadChecked = true;
        return r.fulfill({ json: { id: "synthetic" } });
      }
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
      if (op === "mail")
        return r.fulfill({
          json: {
            ref: "SU-0123456789AB",
            category: "Theft",
            stage: "Received",
            messages: [],
            description: "Test only",
          },
        });
      if (op === "site")
        return r.fulfill({
          json: {
            name: "ABC Holdings",
            enabled: true,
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
  assert.equal(await page.locator(".launch-grid a").count(), 4);
  for (const width of [1440, 768, 320]) {
    await page.setViewportSize({ width, height: 840 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  }
  await page.setViewportSize({ width: 390, height: 844 });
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
  await page.getByRole("button", { name: "Change details" }).click();
  await page.getByLabel("Work email").fill("intake@abc-holdings.invalid");
  await page.getByRole("button", { name: "Request code" }).click();
  await page.getByText("Check the verified test inbox").waitFor();
  assert.equal(await page.locator("code").count(), 0);
  assert.equal(await page.getByText("Copy command").count(), 0);
  await page.getByRole("button", { name: "Change details" }).click();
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
  await page.goto(root + "/");
  const operator = page.getByRole("link", {
    name: /Platform.*Operator sign in/,
  });
  assert.equal(await operator.getAttribute("href"), root + "/platform");
  await operator.click();
  await page.waitForURL(root + "/platform");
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
  await page.getByRole("button", { name: "Follow up on a report" }).click();
  await page.getByLabel("Reference").fill("SU-0123456789AB");
  await page.getByLabel("Access key").fill("a".repeat(32));
  await page.getByRole("button", { name: "Open mailbox" }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: "sample.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.alloc(5242880, 255),
  });
  await page.getByRole("button", { name: "Upload evidence" }).click();
  await page
    .getByText("Evidence stored.", { exact: true })
    .waitFor({ timeout: 20000 });
  assert.ok(uploadChecked);
  await page.goto(root + "/company/register");
  await page.getByLabel("Company legal name").waitFor();
  await page.getByLabel("Administrator email").waitFor();
  await page.getByText(/Gmail, Outlook/).waitFor();
  assert.equal(
    await page.locator('[name="plan"],.testbar,.sandbox').count(),
    0,
  );
  assert(
    !(await page.locator("body").innerText()).includes(new URL(root).host),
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
