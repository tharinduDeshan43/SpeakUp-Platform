import { test, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { db } from "../api/base";
import { addReports, workspace } from "./ceo-fixture";

test.afterAll(async () => {
  await db.$disconnect();
});

test("an invited CEO can refresh company counts but cannot browse reports", async ({
  page,
}) => {
  const staff = process.env.STAFF_ORIGIN!,
    org = workspace();
  const ceo = "ceo@" + org.slug + ".invalid";
  const post = (op: string, data: object) =>
    page.request.post(staff + "/api/" + op, {
      headers: { origin: staff, "X-Speak": "1" },
      data,
    });
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  const sign = async (email: string) => {
    await page.getByLabel("Company site address").fill(org.slug);
    await page.getByLabel("Work email").fill(email);
    await click("Request code");
    await expect(page.getByLabel("Verification code")).toBeVisible();
    const otp = execFileSync(
      process.execPath,
      ["scripts/mail.mjs", email, org.slug],
      { encoding: "utf8" },
    ).trim();
    await page.getByLabel("Verification code").fill(otp);
    await click("Sign in");
    await expect(page.getByText("Sign out")).toBeVisible();
  };
  expect((await post("register", org)).ok()).toBe(true);
  await page.goto(staff);
  await sign(org.email);
  await click("Team");
  await page.getByRole("radio", { name: "Other roles" }).check();
  await page.getByLabel("Additional role").selectOption("CEO");
  await expect(page.getByText(/No access to individual reports/)).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /identity/ })).toHaveCount(0);
  await page.getByLabel("Full name").fill("Avery West");
  await page.getByLabel("Work email").fill(ceo);
  await click("Add member");
  await expect(page.getByText(ceo, { exact: true })).toBeVisible();
  await click("Sign out");
  await expect(page.getByLabel("Company site address")).toBeVisible();
  await sign(ceo);
  await expect(
    page.getByRole("heading", { name: "CEO dashboard" }),
  ).toBeVisible();
  await expect(page.getByRole("navigation").getByRole("button")).toHaveCount(1);
  await expect(page.getByText("No reports yet")).toBeVisible();
  const ref = await addReports(org.slug, { Received: 2 });
  await click("Refresh");
  await expect(page.getByText("Status counts are private")).toBeVisible();
  await expect(page.getByText("Under 5")).toBeVisible();
  await expect(page.getByText("Resolution rate", { exact: true })).toHaveCount(
    0,
  );
  await addReports(org.slug, {
    Received: 6,
    "Under Investigation": 7,
    "Decision Review": 5,
    Resolved: 6,
    Closed: 24,
  });
  await click("Refresh");
  await expect(page.locator(".ceo-totals dd:first-of-type")).toHaveText([
    "50",
    "20",
    "30",
  ]);
  await page.reload();
  await expect(page.getByText("60%", { exact: true })).toBeVisible();
  await expect(page.locator(".ceo-breakdown dt")).toHaveText([
    "Received",
    "Under Investigation",
    "Decision Review",
    "Resolved, awaiting closure",
    "Closed",
  ]);
  await expect(
    page
      .locator("main")
      .locator("a,button:not([aria-label='Refresh']),input,select,textarea"),
  ).toHaveCount(0);
  await expect(page.getByText(ref)).toHaveCount(0);
  expect((await post("case", { action: "detail", ref })).status()).toBe(403);
  await page.screenshot({ path: ".local/ceo-desktop.png", fullPage: true });
  for (const width of [920, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    if (width === 390)
      await page.screenshot({ path: ".local/ceo-mobile.png", fullPage: true });
  }
  await click("Sign out");
  await expect(page.getByLabel("Work email")).toBeVisible();
  expect((await post("me", {})).status()).toBe(401);
});
