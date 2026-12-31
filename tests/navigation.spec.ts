import { test, expect, Page } from "@playwright/test";
import { pages } from "../app/copy";
import { execFileSync } from "node:child_process";
const market = process.env.MARKET_ORIGIN!,
  staff = process.env.STAFF_ORIGIN!,
  ops = process.env.PLATFORM_ORIGIN!;
const click = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true }).click();
async function sign(p: Page, role: string) {
  const platform = role === "platform",
    slug = platform ? "platform" : "gulf-services",
    email = role + "@" + slug + ".invalid";
  await p.goto(platform ? ops : staff);
  if (!platform) await p.getByLabel("Company site address").fill(slug);
  await p.getByLabel("Work email").fill(email);
  await click(p, "Request code");
  await expect(p.getByLabel("Verification code")).toBeVisible();
  await p.getByLabel("Verification code").fill(
    execFileSync(process.execPath, ["scripts/mail.mjs", email], {
      encoding: "utf8",
    }).trim(),
  );
  await click(p, "Sign in");
  await expect(p.getByText("Sign out")).toBeVisible();
}
test("every marketing content route resolves with its title, sitemap and robots", async ({
  request,
  page,
}) => {
  const sitemap = await (await request.get(market + "/sitemap.xml")).text();
  expect(await (await request.get(market + "/robots.txt")).text()).toContain(
    "Disallow: /api/",
  );
  for (const [slug, [title]] of Object.entries(pages)) {
    const res = await request.get(market + "/" + slug);
    expect(res.status()).toBe(200);
    expect((await res.text()).replaceAll("&amp;", "&")).toContain(title);
    expect(sitemap).toContain("/" + slug + "</loc>");
  }
  await page.goto(market);
  await page.getByRole("heading", { name: "Live chat", level: 3 }).click();
  await expect(page).toHaveURL(market + "/live-chat");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Live chat");
  await expect(page.getByText("Example conversation")).toBeVisible();
  await expect(page.getByText(/internal notes separate/)).toBeVisible();
  await click(page, "Product");
  const product = page.getByRole("navigation");
  await expect(
    product.getByRole("link", { name: "Live chat" }),
  ).toHaveAttribute("href", "/live-chat");
  await product.getByRole("link", { name: "Features" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Features");
  await page.getByRole("heading", { name: "Live chat", level: 3 }).click();
  await expect(page).toHaveURL(market + "/live-chat");
  await click(page, "Solutions");
  await page.getByRole("navigation").getByText("Employee surveys").click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Employee surveys",
  );
  await page.goto(market + "/status");
  await expect(page.getByText("API and database responded.")).toBeVisible();
  expect((await page.goto(market + "/unknown-route"))?.status()).toBe(404);
  await expect(page.getByText("Page unavailable")).toBeVisible();
});
test("team detects existing email, keeps edits and handles a stale roster", async ({
  page,
}) => {
  await sign(page, "owner");
  const buttons = page.locator("button:visible");
  const noUnderlinedActions = async () =>
    expect(
      await buttons.evaluateAll(
        (nodes) =>
          nodes.filter((node) =>
            getComputedStyle(node).textDecorationLine.includes("underline"),
          ).length,
      ),
    ).toBe(0);
  await noUnderlinedActions();
  const manage = page.getByRole("button", { name: "Manage team" });
  await expect(manage).toHaveCSS("border-top-style", "solid");
  await page.screenshot({ path: ".local/updated-actions.png", fullPage: true });
  await manage.click();
  await click(page, "Invite member");
  await page.getByRole("radio", { name: "Other roles" }).check();
  await page.getByLabel("Additional role").selectOption("CEO");
  const address = page.getByLabel("Work email");
  const name = page.getByLabel("Full name");
  const add = page.getByRole("button", { name: "Add member", exact: true });
  const alert = page.locator(".team-invite").getByRole("alert");
  await name.fill("Avery West");
  await address.fill("OWNER@Gulf-Services.invalid");
  await expect(address).toHaveAttribute("aria-invalid", "true");
  await expect(address).toHaveAccessibleDescription(/Owner.*Verified/);
  await expect(add).toBeDisabled();
  await click(page, "View member");
  await expect(
    page
      .locator(".team-member")
      .filter({ hasText: "owner@gulf-services.invalid" }),
  ).toBeFocused();
  const email = "avery-" + Date.now() + "@example.invalid";
  await address.fill(email);
  await expect(alert).toHaveCount(0);
  await expect(add).toBeEnabled();
  // A second window adds the email after the page was loaded.
  const other = await page.request.post(staff + "/api/manage", {
    headers: { origin: staff, "X-Speak": "1" },
    data: { action: "invite", role: "Employee", name: "Avery West", email },
  });
  expect(other.ok()).toBe(true);
  await add.click();
  await expect(alert).toContainText("Employee · Pending");
  await expect(address).toBeFocused();
  await expect(name).toHaveValue("Avery West");
  await expect(page.getByLabel("Additional role")).toHaveValue("CEO");
  await expect(add).toBeDisabled();
  await noUnderlinedActions();
  await expect(
    page.locator(".team-list > div").filter({ hasText: email }),
  ).toHaveCount(1);
  await page
    .locator(".team-invite")
    .screenshot({ path: ".local/duplicate-invite.png" });
  for (const width of [768, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    if (width === 390)
      await page
        .locator(".team-invite")
        .screenshot({ path: ".local/duplicate-mobile.png" });
  }
  await address.fill("different@example.invalid");
  await expect(address).not.toHaveAttribute("aria-invalid", "true");
  await expect(add).toBeEnabled();
  await expect(alert).toHaveCount(0);
});
test("readiness evidence, subscription and policy approval", async ({
  page,
  browser,
}) => {
  await sign(page, "owner");
  await click(page, "Readiness");
  await expect(page.getByText("Regional sources")).toBeVisible();
  const file = page.waitForEvent("download");
  await click(page, "Download configuration evidence");
  expect((await file).suggestedFilename()).toBe("configuration-evidence.json");
  await expect(page.getByRole("button", { name: "Subscription" })).toHaveCount(
    0,
  );
  await click(page, "Ethics");
  await page.getByText("Create a policy or training").click();
  const title = "Fictional policy " + Date.now();
  await page.getByLabel(/Title/).fill(title);
  await page.getByLabel("Content").fill("Only use fictional examples.");
  await click(page, "Submit draft");
  await expect(page.getByText(/Draft sent/)).toBeVisible();
  const other = await browser.newPage();
  other.on("dialog", (d) => d.accept());
  await sign(other, "compliance");
  const card = other.locator("section.card").filter({ hasText: title });
  await card.getByText("Approve and publish").click();
  await expect(card.getByText(/Published/)).toBeVisible();
  await other.close();
  await page.reload();
  await click(page, "Ethics");
  const published = page.locator("section.card").filter({ hasText: title });
  await published.getByRole("checkbox").check();
  await published.getByRole("button", { name: "Complete" }).click();
  await expect(published.getByText("Completed")).toBeVisible();
});
test("operations takes a demo request to resolution and has no case inbox", async ({
  page,
  request,
}) => {
  const msg = "Fictional enquiry " + Date.now();
  const res = await request.post(market + "/api/contact", {
    headers: { origin: market, "x-speak": "1" },
    data: {
      kind: "Demo",
      message: msg,
      name: "Test Company",
      email: "demo@fiction.invalid",
    },
  });
  expect(res.ok()).toBe(true);
  await sign(page, "platform");
  page.on("dialog", (d) => d.accept());
  const card = page.locator("section").filter({ hasText: msg }).last();
  await card.getByRole("button", { name: "Resolve", exact: true }).click();
  await expect(card.getByText("Demo · Resolved")).toBeVisible();
  await expect(page.getByRole("button", { name: "Inbox" })).toHaveCount(0);
});
