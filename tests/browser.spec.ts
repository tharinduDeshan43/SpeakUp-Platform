import { test, expect, type Page } from "@playwright/test";
import { execFileSync, spawnSync } from "node:child_process";
import { AxeBuilder } from "@axe-core/playwright";
import { randomUUID } from "node:crypto";
const market = process.env.MARKET_ORIGIN!,
  staff = process.env.STAFF_ORIGIN!,
  portal = process.env.PORTAL_ORIGIN!,
  // Keep automated sign-ins and report alerts on a local-only company.
  fixture = "ceylon-technologies",
  site = portal + "/" + fixture;
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
test("same address in two companies resolves only the requested company code", async ({
  request,
}) => {
  const email = randomUUID() + "@fiction.invalid";
  const sites = ["org-" + randomUUID(), "org-" + randomUUID()];
  const post = async (op: string, data: Record<string, unknown>) =>
    request.post(staff + "/api/" + op, {
      headers: { origin: staff, "X-Speak": "1" },
      data,
    });
  for (const slug of sites) {
    expect(
      (
        await post("register", {
          slug,
          email,
          name: "Test workspace",
          admin: "Test owner",
          country: "Sri Lanka",
          industry: "IT",
          language: "en",
          currency: "USD",
          plan: "Starter",
          size: 60,
          address: "Test",
          phone: "000",
          trading: "",
          registration: "",
          website: "",
        })
      ).ok(),
    ).toBe(true);
    expect((await post("challenge", { slug, email })).ok()).toBe(true);
  }
  const ambiguous = spawnSync(process.execPath, ["scripts/mail.mjs", email], {
    encoding: "utf8",
  });
  expect(ambiguous.status).toBe(1);
  expect(ambiguous.stdout).toBe("");
  for (const slug of sites) {
    const code = execFileSync(
      process.execPath,
      ["scripts/mail.mjs", email, slug],
      { encoding: "utf8" },
    ).trim();
    expect((await post("login", { slug, email, code })).ok()).toBe(true);
    expect((await (await post("me", {})).json()).site).toBe(slug);
    expect((await post("logout", {})).ok()).toBe(true);
  }
});
async function signin(page: Page, role: string) {
  const email = role + "@" + fixture + ".invalid";
  await page.goto(staff);
  await expect(
    page.getByText("your@email.invalid", { exact: false }),
  ).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Copy command" })).toHaveCount(
    0,
  );
  await page.getByLabel("Company site address").fill(fixture);
  await page.getByLabel("Work email").fill(email);
  await button(page, "Request code").click();
  await expect(page.getByLabel("Verification code")).toBeVisible();
  const command = "node scripts/mail.mjs " + email + " " + fixture;
  await expect(page.locator("code")).toHaveText(command);
  await page.context().grantPermissions(["clipboard-write"], { origin: staff });
  // Capture the clipboard write without replacing the user's clipboard contents.
  await page.evaluate(() => {
    Object.defineProperty(navigator.clipboard, "writeText", {
      value: async (text: string) => {
        document.body.dataset.copied = text;
      },
    });
  });
  await button(page, "Copy command").click();
  await expect(page.locator("body")).toHaveAttribute("data-copied", command);
  const code = execFileSync(process.execPath, command.split(" ").slice(1), {
    encoding: "utf8",
  }).trim();
  await page.getByLabel("Verification code").fill(code);
  await button(page, "Sign in").click();
  await expect(button(page, "Sign out")).toBeVisible();
}
test("local code helper rejects the old placeholder and an unrelated workspace", () => {
  for (const args of [
    ["your@email.invalid"],
    ["intake@abc-holdings.invalid", "gulf-services"],
  ]) {
    const result = spawnSync(process.execPath, ["scripts/mail.mjs", ...args], {
      encoding: "utf8",
    });
    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("Request code");
  }
});
test("marketing, contact and free registration", async ({ page }) => {
  page.on("pageerror", (e) => console.log(e.message.slice(0, 120)));
  page.on("console", (e) => {
    if (e.type() === "error") console.log(e.text().slice(0, 160));
  });
  expect((await page.request.get(market + "/favicon.ico")).status()).toBe(200);
  await page.goto(market);
  await expect(page.getByText("Create a workspace")).toBeVisible();
  await expect(page.getByText("Pricing", { exact: true })).toHaveCount(0);
  await page.screenshot({ path: ".local/home.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(market);
  await expect(page.getByText("Create a workspace")).toBeVisible();
  await page.screenshot({ path: ".local/mobile.png" });
  await page.getByText("Book a demo").click();
  await page.getByLabel("Name").fill("Fictional Example");
  await page.getByLabel("Email").fill("test@fiction.invalid");
  await page.getByLabel("Message").fill("QA demo request");
  await button(page, "Send request").click();
  await expect(page.getByText(/saved in the local/)).toBeVisible();
  await page.goto(staff + "/register");
  await expect(page.getByLabel("Company legal name")).toBeVisible();
});
test("mobile reporter, Arabic direction, keyboard input, intake and private replies", async ({
  page,
  browser,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const response = await page.goto(site);
  expect(response?.headers()["referrer-policy"]).toBe("no-referrer");
  await expect(button(page, "Submit a report")).toBeVisible();
  await page.screenshot({ path: ".local/site.png", fullPage: true });
  await page.getByLabel("Language").selectOption("ar");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await page.getByLabel("Language").selectOption("en");
  const violations = (
    await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
      .analyze()
  ).violations;
  expect(violations.map((v) => v.id)).toEqual([]);
  await button(page, "Submit a report").press("Enter");
  await page
    .getByLabel("What happened?")
    .fill("A synthetic issue for a QA smoke test");
  await button(page, "Review").click();
  await button(page, "Send report").click();
  await expect(page.getByText("Report received")).toBeVisible();
  const ref = await page.locator("strong[dir=ltr]").first().innerText();
  const key = await page.locator("strong[dir=ltr]").last().innerText();
  const handler = await browser.newPage();
  await signin(handler, "intake");
  await handler.getByLabel("Search").fill(ref);
  await button(handler, ref).click();
  await handler.getByLabel("Internal only").fill("Secret staff test note");
  await button(handler, "Save entry").click();
  await expect(handler.getByText("Secret staff test note")).toBeVisible();
  await handler.getByLabel("Internal only").fill("Private unsent note");
  await expect(button(handler, "Case details")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(handler.getByLabel("Visible to reporter")).toBeHidden();
  await button(handler, "Live chat").click();
  await expect(handler.getByLabel("Internal only")).toBeHidden();
  await expect(button(handler, "Recuse")).toHaveCount(0);
  await expect(
    handler.getByRole("heading", { name: "Next step" }),
  ).toBeHidden();
  await expect(handler.getByLabel("Visible to reporter")).toHaveValue("");
  await handler.getByLabel("Visible to reporter").fill("Unsent chat draft");
  await button(handler, "Case details").click();
  await expect(handler.getByLabel("Internal only")).toHaveValue(
    "Private unsent note",
  );
  await button(handler, "Live chat").click();
  await expect(handler.getByLabel("Visible to reporter")).toHaveValue(
    "Unsent chat draft",
  );
  await handler.getByLabel("Visible to reporter").fill("Can you tell us more?");
  await button(handler, "Send message").click();
  await expect(handler.getByText("Can you tell us more?")).toBeVisible();
  await page.reload();
  await button(page, "Follow up on a report").click();
  await page.getByLabel("Reference").fill(ref);
  await page.getByLabel("Access key").fill(key);
  await button(page, "Open mailbox").click();
  await expect(button(page, "My report")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByLabel("Your message")).toBeHidden();
  await button(page, "Live chat").click();
  await expect(page.getByRole("heading", { name: "Your files" })).toBeHidden();
  await expect(
    page.getByText("A synthetic issue for a QA smoke test"),
  ).toBeHidden();
  await expect(page.getByText("Can you tell us more?")).toBeVisible();
  await expect(page.getByText("Secret staff test note")).toHaveCount(0);
  await page.getByLabel("Your message").fill("Synthetic reply");
  await button(page, "Send message").click();
  await expect(page.getByText("Synthetic reply")).toBeVisible();
  const reporterLog = page.getByRole("log", { name: "Conversation" });
  const staffLog = handler.getByRole("log", { name: "Conversation" });
  await expect(staffLog.getByText("Synthetic reply")).toHaveCount(1);
  await expect(
    handler.getByText("Live updates", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Live updates", { exact: true })).toBeVisible();
  await page.getByLabel("Your message").fill("Keep my unsent reply");
  await button(page, "My report").click();
  await expect(page.getByText("Message sent.", { exact: true })).toBeHidden();
  await expect(page.getByRole("heading", { name: "Your files" })).toBeVisible();
  await expect(page.getByLabel("Your message")).toBeHidden();
  await handler
    .getByLabel("Visible to reporter")
    .fill("Live case team follow-up");
  await button(handler, "Send message").click();
  await expect(button(page, "Live chat")).toContainText("1 new");
  await page.screenshot({
    path: ".local/reporter-overview.png",
    fullPage: true,
  });
  await button(page, "Live chat").click();
  await expect(button(page, "Live chat")).not.toContainText("1 new");
  await expect(reporterLog.getByText("Live case team follow-up")).toHaveCount(
    1,
  );
  await expect(page.getByLabel("Your message")).toHaveValue(
    "Keep my unsent reply",
  );
  await button(handler, "Case details").click();
  await expect(handler.getByLabel("Internal only")).toHaveValue(
    "Private unsent note",
  );
  await button(handler, "Save entry").click();
  await expect(handler.getByText("Private unsent note")).toBeVisible();
  await handler.getByLabel("Internal only").fill("Internal draft only");
  await button(page, "Send message").click();
  await expect(button(handler, "Live chat")).toContainText("1 new");
  await expect(handler.getByLabel("Internal only")).toHaveValue(
    "Internal draft only",
  );
  await button(handler, "Live chat").click();
  await expect(staffLog.getByText("Keep my unsent reply")).toHaveCount(1);
  await expect(handler.getByLabel("Visible to reporter")).toHaveValue("");
  await expect(button(handler, "Live chat")).not.toContainText("1 new");
  await expect(reporterLog).not.toContainText("Private unsent note");
  await expect(staffLog).not.toContainText("Private unsent note");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  for (const p of [page, handler]) {
    await expect(p.locator("body")).toHaveCSS("font-family", /Nunito/);
    await expect(
      p.getByRole("button", { name: "Live chat", exact: true }),
    ).toHaveCSS("font-family", /Nunito/);
    await expect(p.locator(".chat-compose textarea")).toHaveCSS(
      "font-family",
      /Nunito/,
    );
  }
  await page.screenshot({ path: ".local/chat-reporter.png", fullPage: true });
  await handler.screenshot({ path: ".local/chat-team.png", fullPage: true });
  await handler.setViewportSize({ width: 320, height: 800 });
  expect(
    await handler.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await handler.close();
});
test("separate attachment failures, mailbox retry and authorized case files at phone widths", async ({
  page,
  browser,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(site);
  await button(page, "Submit a report").click();
  await page.getByLabel("What happened?").fill("Synthetic upload exercise.");
  await button(page, "Review").click();
  const picker = page.getByLabel("Choose evidence files");
  const image = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 16;
    c.height = 16;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#6041cc";
    ctx.fillRect(0, 0, 16, 16);
    return c.toDataURL("image/jpeg").split(",")[1];
  });
  const file = {
    name: "private-phone-name.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from(image, "base64"),
  };
  const broken = {
    name: "broken.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-broken"),
  };
  await picker.setInputFiles([{ ...broken, name: "bad.exe" }]);
  await expect(
    page.getByRole("alert").filter({ hasText: "supported formats" }),
  ).toBeVisible();
  await picker.setInputFiles([file, broken]);
  await expect(page.getByText(file.name)).toBeVisible();
  await expect(page.getByText(broken.name)).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.screenshot({ path: ".local/assets-review.png", fullPage: true });
  await button(page, "Send report").click();
  await expect(page.getByText("Report received")).toBeVisible();
  await expect(page.getByText(/Your report was saved/)).toBeVisible();
  const ref = await page.locator("strong[dir=ltr]").first().innerText();
  await button(page, "Open mailbox").click();
  await expect(page.locator(".asset-list")).toContainText("JPEG");
  await button(page, "Remove broken.pdf").click();
  const sheet = await browser.newPage();
  await sheet.setContent("<p>Fictional document</p>");
  const pdf = {
    name: "another-private-name.pdf",
    mimeType: "application/pdf",
    buffer: await sheet.pdf({ pageRanges: "1", width: "2in", height: "2in" }),
  };
  await sheet.close();
  await picker.setInputFiles([pdf]);
  await button(page, "Live chat").click();
  await expect(page.getByText(pdf.name)).toBeHidden();
  await button(page, "My report").click();
  await expect(page.getByText(pdf.name)).toBeVisible();
  await button(page, "Upload evidence").click();
  await expect(page.locator(".asset-list")).toContainText("2 files");
  await expect(page.getByText(file.name)).toHaveCount(0);
  await expect(page.getByText(pdf.name)).toHaveCount(0);
  await page.screenshot({ path: ".local/assets-mail.png", fullPage: true });
  const handler = await browser.newPage();
  await signin(handler, "intake");
  await handler.getByLabel("Search").fill(ref);
  await button(handler, ref).click();
  const list = handler.locator(".asset-list");
  await expect(list).toContainText("2 files");
  await expect(list).not.toContainText("private-");
  if (await list.getByText("Awaiting scan").count()) {
    await expect(list.getByRole("button", { name: /Download/ })).toHaveCount(0);
  } else {
    const downloaded = handler.waitForEvent("download");
    await list.getByRole("button", { name: /Download JPEG/ }).click();
    expect((await downloaded).suggestedFilename()).toMatch(
      /^evidence-.+\.jpg$/,
    );
  }
  await handler.getByLabel("Filter files by type").selectOption("Documents");
  await expect(list).not.toContainText("JPEG");
  await handler.getByLabel("Filter files by type").selectOption("All");
  // A decoded-and-verified silent 32x24 VP8 canvas sample. Live capture can
  // produce an empty file in a background tab, leaving the picker disabled.
  const clip = Buffer.from(
    "GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQRChYECGFOAZwEAAAAAAAJMEU2bdLlNu4tTq4QV" +
      "SalmU6yBbk27i1OrhBZUrmtTrIGTTbuLU6uEH0O2dVOsgdRNu4xTq4QcU7trU6yCAjrsrgAAAAAAAAAA" +
      "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmoCrXsYMPQkBEiYRELwU/TYCG" +
      "Q2hyb21lV0GGQ2hyb21lFlSua7yuuteBAXPFh+7FY+AfHluDgQFV7oEBhoVWX1ZQOOCdsIEguoEYU8CB" +
      "AVWwkFWxgQFVuYECVbqBDVW7gQEfQ7Z1AQAAAAAAAVrngQCg5aG4gQAAAHACAJ0BKiAAGAAABwiFhYiZ" +
      "hIgBJBATp5YzMxbA/v+neT//lFH//5RR//+UUf/lE9RRPwB1oaimpu6BAaWhUAIAnQEqIAAYAAAHCIWF" +
      "iJmEiAEkEAA8h55OAP7/uoMAoLehloEA6ADRAQAAEAkgAMAAwsF/oABDgAB1oZmml+6BAaWS0QEAABAJ" +
      "IADAAMLBf6AAQ4AA+4EAoPuh2oEB0QBxBAAAEAkgAMBADIifAfwB/YD+A84zoL2B/YD+A5/2ZM3k5sAI" +
      "cP7yiH/986pceU/+Mnm3sF/UreK6O+lVoT9Z/GhvmAV3ZpV5JL/jBfqK9+JvpjzKAHWhmaaX7oEBpZLR" +
      "AQAAEAkgAMAAwsF/oABDgAD7geiguKGWgQK8ANEBAAAQCSAAwADCwX+gAEOAAHWhmaaX7oEBpZLRAQAA" +
      "EAkgAMAAwsF/oABDgAD7ggHRHFO7a427i7OBALeG94EB8YHU",
    "base64",
  );
  await handler.getByLabel("Choose evidence files").setInputFiles([
    {
      name: "staff-clip.webm",
      mimeType: "video/webm",
      buffer: clip,
    },
  ]);
  await expect(
    handler.getByText("staff-clip.webm", { exact: true }),
  ).toBeVisible();
  await button(handler, "Upload evidence").click();
  await expect(list).toContainText("3 files");
  await expect(list).toContainText("WebM");
  await expect(list).toContainText("Case team");
  await handler.setViewportSize({ width: 320, height: 844 });
  expect(
    await handler.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await list.locator("..").screenshot({ path: ".local/assets-team.png" });
  await button(page, "Refresh").click();
  await expect(page.locator(".asset-list")).toContainText("2 files");
  await expect(page.locator(".asset-list")).not.toContainText("Case team");
  await handler.close();
});

test("owner cannot see cases and can open the correct channel", async ({
  page,
}) => {
  await signin(page, "owner");
  await expect(button(page, "Inbox")).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Reporting forms" }),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByText("Verified members")).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(390);
  await button(page, "Edit Main form").click();
  await expect(page.getByLabel(/Step .* of 13/)).toBeVisible();
  await button(page, "Menu").click();
  await button(page, "Share form").click();
  await expect(
    page.getByRole("link", { name: new URL(site).pathname }),
  ).toHaveAttribute("href", site);
  await expect(page.getByRole("img")).toBeVisible();
  await button(page, "Sign out").click();
  await expect(button(page, "Request code")).toBeVisible();
});
test("mobile compliance review requires an explicit decision and separates personal work", async ({
  page,
  browser,
}) => {
  const party = "Sample vendor " + randomUUID();
  await signin(page, "employee");
  await page.getByText("Declare a conflict, gift or hospitality").click();
  await page.getByLabel("Third party or related interest").fill(party);
  await page
    .getByLabel("Details and business purpose")
    .fill("Synthetic declaration");
  await button(page, "Submit declaration").click();
  await expect(
    page.getByText("Submitted for compliance review."),
  ).toBeVisible();
  const reviewer = await browser.newPage({
    viewport: { width: 390, height: 844 },
  });
  try {
    reviewer.on("dialog", (d) => d.accept());
    await signin(reviewer, "compliance");
    const entry = reviewer
      .locator("div.card")
      .filter({ hasText: party })
      .last();
    const decision = entry.getByRole("combobox", {
      name: "Decision",
      exact: true,
    });
    await expect(decision).toBeInViewport();
    await expect(decision).toHaveValue("");
    await expect(decision).toHaveJSProperty("required", true);
    await button(reviewer, "My tasks").click();
    await expect(entry).toHaveCount(0);
    await button(reviewer, "Reviews").click();
    await decision.selectOption("Declined");
    await entry.getByLabel("Rationale and mitigation").fill("Training example");
    await button(reviewer, "Record decision")
      .and(entry.locator("button"))
      .click();
    await expect(reviewer.getByText(/Decision recorded/)).toBeVisible();
    await button(page, "Refresh").click();
    await expect(
      page
        .locator("div.card")
        .filter({ hasText: party })
        .getByText(/Annual conflict · Declined/),
    ).toBeVisible();
  } finally {
    await reviewer.close();
  }
});
test("server boundaries, cache, CSRF checks, safe invalid site", async ({
  request,
  page,
}) => {
  for (const [base, op, origin, status] of [
    [portal, "me", portal, 400],
    [staff, "me", staff, 401],
    [staff, "me", portal, 403],
    [market, "case", market, 404],
    [portal, "site", portal, 404],
  ] as const) {
    const res = await request.post(base + "/api/" + op, {
      headers: { origin, "X-Speak": "1" },
      data: op === "site" ? { slug: "does-not-exist" } : {},
    });
    expect(res.status()).toBe(status);
    expect(res.headers()["cache-control"]).toContain("no-store");
  }
  await page.goto(portal + "/does-not-exist");
  await expect(page.locator("main").getByRole("alert")).toContainText(
    "unavailable",
  );
  await expect(page.getByText("ABC Holdings")).toHaveCount(0);
});
