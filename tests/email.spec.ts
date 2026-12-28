import { expect, test } from "@playwright/test";
import {
  codeEmail,
  invitationEmail,
  updateEmail,
} from "../api/email-templates";

test("emails fit narrow screens and work without remote images or scripts", async ({
  page,
}) => {
  const url = "https://preview.example.invalid/speakup-test/company";
  const code = "81245637";
  const site = "s".repeat(59);
  const requests: string[] = [];
  await page.route("**/*", (route) => {
    requests.push(route.request().url());
    return route.abort();
  });
  const codes = (["member", "test-company", "platform", "setup"] as const).map(
    (purpose) => codeEmail(code, purpose),
  );
  const invite = invitationEmail(site, url);
  const activity = updateEmail("workspace", url);
  for (const message of [...codes, invite, activity, updateEmail("test")]) {
    await page.setContent(message.html);
    await expect(
      page
        .locator("td")
        .filter({ hasText: /^\s*SpeakUp\s*$/ })
        .last(),
    ).toBeVisible();
    await expect(page.getByRole("heading")).toBeVisible();
    expect(await page.locator("script,img,form,iframe").count()).toBe(0);
    if (codes.includes(message)) {
      expect(message.subject).not.toContain(code);
      expect(message.text.match(/\d{8}/g)).toEqual([code]);
      await expect(page.locator(".digits")).toHaveText(code);
      await expect(page.locator("body")).toContainText("10 minutes");
      await expect(page.locator("body > div").first()).not.toContainText(code);
    }
    if (message === invite || message === activity) {
      await expect(page.getByRole("link")).toHaveAttribute("href", url);
      expect(message.text).toContain(url);
    } else {
      await expect(page.getByRole("link")).toHaveCount(0);
    }
    if (message === invite)
      await expect(page.locator("body")).toContainText(site);
    for (const width of [720, 390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width);
      if (codes.includes(message)) {
        expect(
          await page
            .locator(".digits")
            .evaluate((el) => el.scrollWidth <= el.clientWidth),
        ).toBe(true);
      }
    }
    // Some email clients drop the entire head, including media queries.
    await page
      .locator("head style")
      .evaluateAll((styles) => styles.forEach((style) => style.remove()));
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(320);
    if (codes.includes(message)) {
      expect(
        await page
          .locator(".digits")
          .evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toBe(true);
    }
  }
  expect(requests).toEqual([]);
});

test("mail templates reject malformed codes and unexpected sign-in links", () => {
  expect(() => codeEmail("1111<a/>", "member")).toThrow();
  for (const url of [
    "javascript:alert(1)",
    "https://preview.example.invalid/speakup-test/company?ref=private",
  ]) {
    expect(() => invitationEmail("demo", url)).toThrow();
    expect(() => updateEmail("workspace", url)).toThrow();
  }
});
