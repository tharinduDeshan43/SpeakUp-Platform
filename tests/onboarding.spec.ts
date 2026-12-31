import { test, expect, Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
const staff = process.env.STAFF_ORIGIN!,
  portal = process.env.PORTAL_ORIGIN!;
const slug = "fiction-" + randomUUID();
const click = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true }).click();
async function sign(page: Page, role: string) {
  const email = role + "@" + slug + ".invalid";
  if (role !== "owner") {
    await page.goto(staff);
    await page.getByLabel("Company site address").fill(slug);
    await page.getByLabel("Work email").fill(email);
  }
  await click(page, "Request code");
  await expect(page.getByLabel("Verification code")).toBeVisible();
  await page.getByLabel("Verification code").fill(
    execFileSync(process.execPath, ["scripts/mail.mjs", email], {
      encoding: "utf8",
    }).trim(),
  );
  await click(page, "Sign in");
  await expect(page.getByText("Sign out")).toBeVisible();
}
test("register, verify, resume a draft, test, publish and collect anonymous survey ratings", async ({
  page,
  browser,
}) => {
  test.setTimeout(110000);
  await page.goto(staff + "/register");
  for (const [name, value] of Object.entries({
    name: "New Company",
    slug,
    country: "Germany",
    industry: "Technology",
    size: "80",
    address: "Sample street",
    admin: "Fictional Owner",
    email: "owner@" + slug + ".invalid",
    phone: "000000",
  })) {
    await page.locator('[name="' + name + '"]').fill(value);
  }
  await click(page, "Register company");
  await sign(page, "owner");
  const step = page.getByLabel(/Step .* of 13/);
  await step.selectOption("13");
  const publication = page.getByRole("button", { name: "Publish website" });
  await expect(publication).toBeDisabled();
  await expect(page.getByText("Missing", { exact: true })).toHaveCount(2);
  await click(page, "Go to step 12");
  await expect(page.getByText("Before submitting a test")).toBeVisible();
  await expect(page.getByRole("button", { name: "Submit test" })).toHaveCount(
    0,
  );
  await click(page, "Go to step 9");
  for (const name of ["privacy", "policy", "external"])
    await page.locator('[name="' + name + '"]').fill("Synthetic " + name);
  await click(page, "Save draft");
  await expect(page.getByText("Draft saved.")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Privacy notice")).toHaveValue(
    "Synthetic privacy",
  );
  await step.selectOption("8");
  await click(page, "Add question");
  await page.getByLabel("Question label").fill("Where was the item stored?");
  await page.getByLabel("Answer type").selectOption("Dropdown");
  await page.getByLabel("Choices ·").fill("Locker\nWarehouse");
  await page.getByLabel("Show for").selectOption("Theft");
  await page.getByLabel("Require an answer").check();
  await step.selectOption("11");
  await page.getByLabel("Preview category").selectOption("Theft");
  await expect(page.getByLabel(/Where was/)).toBeVisible();
  await step.selectOption("13");
  const roleCard = (name: string) =>
    page.getByRole("radio", { name, exact: true });
  const additional = page.getByRole("combobox", { name: "Additional role" });
  const identity = page.getByRole("checkbox", { name: /reporter/ });
  for (const role of ["Intake", "Independent"]) {
    const mail = role.toLowerCase() + "@" + slug + ".invalid";
    await click(page, "Manage " + role.toLowerCase());
    await expect(roleCard(role)).toBeChecked();
    await expect(additional).toHaveCount(0);
    await expect(identity).not.toBeChecked();
    if (role === "Intake") {
      await page.screenshot({ path: ".local/team-simple.png" });
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(page.getByRole("radio")).toHaveCount(3);
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
        .toBeLessThanOrEqual(390);
      await page.screenshot({ path: ".local/team-mobile.png", fullPage: true });
      await identity.check();
      await roleCard("Independent").check();
      await expect(identity).not.toBeChecked();
      await roleCard("Other roles").check();
      await expect(additional).toHaveValue("");
      await expect(additional).toHaveJSProperty("required", true);
      await expect(additional.getByRole("option")).toHaveCount(7);
      for (const extra of [
        "CEO",
        "Investigator",
        "External",
        "Survey",
        "Employee",
        "Compliance",
      ]) {
        await additional.selectOption(extra);
        await expect(page.locator(".role-description")).not.toBeEmpty();
        await expect(identity).toHaveCount(extra === "Investigator" ? 1 : 0);
        const expiry = page.getByLabel(/Access expires/);
        await expect(expiry).toHaveCount(extra === "External" ? 1 : 0);
        if (extra === "External")
          await expect(expiry).toHaveJSProperty("required", true);
      }
      await roleCard(role).check();
      await expect(additional).toHaveCount(0);
      await expect(identity).not.toBeChecked();
      await page.setViewportSize({ width: 1440, height: 960 });
    }
    await expect(
      page.getByText("How to verify a pending member"),
    ).toBeVisible();
    await page.getByLabel("Full name").fill("Fictional " + role);
    await page.getByLabel("Work email").fill(mail);
    await click(page, "Add member");
    await expect(page.getByText(mail, { exact: false })).toBeVisible();
    if (role === "Intake") await expect(roleCard("Independent")).toBeChecked();
    await click(page, "Back to portal setup");
    await expect(page.getByText("Pending", { exact: true })).toBeVisible();
    await expect(publication).toBeDisabled();
    const member = await browser.newPage();
    await sign(member, role.toLowerCase());
    await member.close();
    await click(page, "Refresh");
    await expect(page.getByText("Pending", { exact: true })).toHaveCount(0);
  }
  await expect(page.getByText("Verified", { exact: true })).toHaveCount(2);
  await click(page, "Team");
  await click(page, "Invite member");
  await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);
  await roleCard("Other roles").check();
  await additional.selectOption("Survey");
  const surveyEmail = "survey@" + slug + ".invalid";
  await page.getByLabel("Full name").fill("Fictional Survey");
  await page.getByLabel("Work email").fill(surveyEmail);
  await click(page, "Add member");
  const surveyRow = page
    .locator(".team-list > div")
    .filter({ hasText: surveyEmail });
  await expect(surveyRow.getByText("Survey", { exact: true })).toBeVisible();
  await expect(surveyRow.getByText("Pending", { exact: true })).toBeVisible();
  await click(page, "Back to portal setup");
  await expect(page.getByText("Verified", { exact: true })).toHaveCount(2);
  await expect(publication).toBeDisabled();
  await click(page, "Go to step 12");
  await page.getByLabel("Test category").selectOption("Theft");
  await page.getByLabel(/Where was/).selectOption("Locker");
  await page.getByLabel("Test description").fill("Fictional test concern");
  await click(page, "Submit test");
  await expect(
    page.getByText("Test submitted to the test inbox."),
  ).toBeVisible();
  await click(page, "Save and continue");
  await expect(publication).toBeEnabled();
  page.on("dialog", (d) => d.accept());
  await click(page, "Publish website");
  await expect(page.getByText("Form published.")).toBeVisible();
  // An owner can publish a second form without losing the original link or
  // sharing its test approval. Return to the main form for the case journey.
  await click(page, "New form");
  await page.getByLabel("Form name", { exact: true }).fill("Site safety");
  await page.getByLabel(/Copy the current form/).check();
  await click(page, "Create form");
  const picker = page.getByRole("combobox", {
    name: "Reporting form",
    exact: true,
  });
  await expect(picker).toHaveValue("site-safety");
  await step.selectOption("13");
  await expect(publication).toBeDisabled();
  await click(page, "Go to step 12");
  await page.getByLabel("Test category").selectOption("Theft");
  await page.getByLabel(/Where was/).selectOption("Locker");
  await page.getByLabel("Test description").fill("Second form test");
  await click(page, "Submit test");
  await expect(
    page.getByText("Test submitted to the test inbox."),
  ).toBeVisible();
  await click(page, "Save and continue");
  await click(page, "Publish website");
  await expect(page.getByText("Form published.")).toBeVisible();
  const extraLink = portal + "/" + slug + "/form/site-safety";
  await expect(
    page.getByRole("link", { name: "Open reporting website" }),
  ).toHaveAttribute("href", extraLink);
  await click(page, "Share form");
  await expect(
    page.getByRole("link", { name: new URL(extraLink).pathname }),
  ).toBeVisible();
  await click(page, "Reporting forms");
  await click(page, "Share Main form");
  await expect(
    page.getByRole("link", { name: "/" + slug, exact: true }),
  ).toBeVisible();
  await click(page, "Reporting forms");
  await click(page, "Share Site safety");
  await expect(
    page.getByRole("link", { name: new URL(extraLink).pathname }),
  ).toBeVisible();
  const extra = await browser.newPage();
  await extra.goto(extraLink);
  await expect(extra.getByText("New Company · Site safety")).toBeVisible();
  await extra.close();
  await click(page, "Portal setup");
  await picker.selectOption("");
  await expect(
    page.getByRole("link", { name: "Open reporting website" }),
  ).toHaveAttribute("href", portal + "/" + slug);
  const audience = await browser.newPage();
  await audience.goto(portal + "/" + slug);
  await expect(audience.getByText("New Company")).toBeVisible();
  await click(audience, "Submit a report");
  const custom = audience.getByLabel(/Where was/);
  await expect(custom).toHaveCount(0);
  await audience.getByLabel("Category").selectOption("Theft");
  await expect(custom).toHaveJSProperty("required", false);
  await custom.selectOption("Warehouse");
  await audience.getByLabel("What happened?").fill("Synthetic inventory issue");
  await click(audience, "Review");
  await expect(audience.getByText(/Warehouse/)).toBeVisible();
  // Drop the response after commit. The browser must retry without duplicating the case.
  let attempts = 0;
  await audience.route("**/api/report", async (route) => {
    attempts++;
    if (attempts === 1) {
      expect((await route.fetch()).ok()).toBe(true);
      await route.abort("failed");
    } else await route.continue();
  });
  await click(audience, "Send report");
  await expect(audience.getByText("Report received")).toBeVisible();
  expect(attempts).toBe(2);
  const ref = await audience.locator("strong[dir=ltr]").first().innerText();
  await click(audience, "Open mailbox");
  const first = await browser.newPage(),
    second = await browser.newPage();
  for (const p of [first, second]) p.on("dialog", (d) => d.accept());
  await sign(first, "intake");
  await expect(first.locator("tbody tr")).toHaveCount(1);
  await click(first, ref);
  await expect(first.getByText(/Warehouse/)).toBeVisible();
  const move = async (p: Page, name: string) => click(p, "Move to " + name);
  await first.getByLabel("Acknowledgement to reporter").fill("Received safely");
  await move(first, "Initial Review");
  await move(first, "Triage");
  await first
    .getByLabel("Eligible handler")
    .selectOption({ label: "Fictional Intake · Intake" });
  await click(first, "Apply");
  await expect(first.getByText(/Assigned to Fictional Intake/)).toBeVisible();
  await move(first, "Assigned");
  await move(first, "Under Investigation");
  await first.getByLabel("Add entry").selectOption("Corrective action");
  await first.getByLabel("Due", { exact: true }).fill("2030-01-01");
  await first.getByLabel("Internal only").fill("Private action plan");
  await click(first, "Save entry");
  await expect(first.getByText(/Complete 1 open/)).toBeVisible();
  await click(first, "Complete");
  await first.getByLabel("Findings").fill("Private findings");
  await move(first, "Decision Review");
  await expect(first.getByText(/Another authorised officer/)).toBeVisible();
  await first.getByText(/Request another officer/).click();
  await click(first, "Request review");
  await expect(
    first.getByText("Review requested.", { exact: true }),
  ).toBeVisible();
  await sign(second, "independent");
  await click(second, ref);
  await second
    .getByLabel("Internal approval rationale")
    .fill("Private approval");
  await move(second, "Resolved");
  await second.getByLabel("Closure feedback").fill("The issue was addressed");
  await move(second, "Closed");
  await expect(second.getByText("Closed", { exact: true })).toBeVisible();
  await click(audience, "Refresh");
  await click(audience, "Live chat");
  await expect(audience.getByText("The issue was addressed")).toBeVisible();
  await expect(
    audience.getByText(/Private action plan|Private approval|Private findings/),
  ).toHaveCount(0);
  await first.close();
  await second.close();
  await click(page, "Surveys");
  await page.getByLabel("Title", { exact: true }).fill("Team health");
  await click(page, "Publish questionnaire");
  const link = page.getByRole("link", { name: /feedback\// });
  await expect(link).toBeVisible();
  await audience.goto((await link.getAttribute("href"))!);
  await expect(audience.getByRole("group")).toHaveCount(4);
  await expect(audience.getByLabel(/participation code/)).toHaveCount(0);
  await expect(audience.getByText("0 of 4 answered")).toBeVisible();
  await click(audience, "Submit feedback");
  await expect(audience.locator("main").getByRole("alert")).toContainText(
    "Rate each statement",
  );
  await expect(audience.getByRole("radio").first()).toBeFocused();
  for (const group of await audience.getByRole("group").all())
    await group.getByLabel("5").check();
  await expect(audience.getByText("4 of 4 answered")).toBeVisible();
  await click(audience, "Submit feedback");
  await expect(audience.getByText("Your feedback was received.")).toBeVisible();
  await click(page, "Close campaign");
  await expect(page.getByText(/Results suppressed/)).toBeVisible();
  await click(page, "New survey");
  await page.getByLabel("Template").selectOption("Exit");
  await page.getByLabel("Title", { exact: true }).fill("Private exit ratings");
  await page.getByLabel(/Statements/).fill("I had access to support.");
  await page.getByLabel(/Require an anonymous single-use code/).check();
  await page.getByLabel("Minimum responses for release").fill("11");
  await expect(
    page.getByRole("button", { name: "Publish questionnaire" }),
  ).toBeDisabled();
  await page.getByLabel("Minimum responses for release").fill("5");
  await page.getByLabel("Number of participation codes").fill("5");
  await click(page, "Publish questionnaire");
  const codesFile = page.waitForEvent("download");
  await click(page, "Download 5 codes");
  const stream = await (await codesFile).createReadStream();
  let text = "";
  for await (const part of stream) text += part;
  const codes = text.trim().split("\n");
  expect(new Set(codes).size).toBe(5);
  await click(page, "Clear codes");
  const exitUrl = (await link.getAttribute("href"))!;
  await audience.setViewportSize({ width: 390, height: 844 });
  for (const [index, code] of codes.entries()) {
    await audience.goto(exitUrl);
    const entry = audience.getByLabel(/participation code/);
    const rating = audience.getByRole("group").getByLabel("4");
    await rating.check();
    if (index < 2) {
      await entry.fill(index === 0 ? "10" : codes[0]);
      await click(audience, "Submit feedback");
      await expect(audience.locator("main").getByRole("alert")).toContainText(
        index === 0 ? "32-character" : "already used",
      );
      await expect(entry).toBeFocused();
      await expect(rating).toBeChecked();
      await expect
        .poll(() =>
          audience.evaluate(() => document.documentElement.scrollWidth),
        )
        .toBeLessThanOrEqual(390);
    }
    await entry.fill(code);
    await click(audience, "Submit feedback");
    await expect(
      audience.getByText("Your feedback was received."),
    ).toBeVisible();
  }
  await audience.close();
  await click(page, "Close campaign");
  await expect(page.getByText("Closed · 5 submissions")).toBeVisible();
  await expect(page.getByText("4 / 5", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Subscription" })).toHaveCount(
    0,
  );
  await click(page, "Team");
  await click(page, "Invite member");
  const reserves: Page[] = [];
  for (const name of ["east", "west"]) {
    await roleCard("Independent").check();
    const summary = page.getByText("Optional backup for conflicts");
    if (!(await page.getByLabel(/Reserve for quarantined/).isVisible()))
      await summary.click();
    await page.getByLabel(/Reserve for quarantined/).check();
    await expect(identity).toHaveCount(0);
    const address = name + "@" + slug + ".invalid";
    await page.getByLabel("Full name").fill("Reserve " + name);
    await page.getByLabel("Work email").fill(address);
    await click(page, "Add member");
    await expect(page.getByText(address)).toBeVisible();
    const member = await browser.newPage();
    member.on("dialog", (d) => d.accept());
    await sign(member, name);
    reserves.push(member);
  }
  const reporter = await browser.newPage();
  await reporter.goto(portal + "/" + slug);
  await click(reporter, "Submit a report");
  await reporter
    .getByLabel("What happened?")
    .fill("Synthetic case about Fictional Intake and Fictional Independent");
  await click(reporter, "Review");
  await click(reporter, "Send report");
  await expect(reporter.getByText("Report received")).toBeVisible();
  const restricted = await reporter
    .locator("strong[dir=ltr]")
    .first()
    .innerText();
  for (const member of reserves) {
    await click(member, "Refresh");
    await expect(member.getByText("Independent reserve review")).toBeVisible();
    await expect(member.getByText(restricted)).toHaveCount(0);
    await click(member, "Accept review");
    await expect(member.getByText("Review recorded.")).toBeVisible();
    if (member === reserves[0])
      await expect(
        member.getByText("Waiting for a second reserve"),
      ).toBeVisible();
  }
  const [east, west] = reserves;
  await click(east, "Refresh");
  await click(east, restricted);
  await east.getByText("Escalation, holds and export").click();
  await click(east, "Hold");
  await east.getByText("Request hold release").click();
  await east
    .getByLabel("Internal justification")
    .fill("Synthetic authorization");
  await click(east, "Submit request");
  await expect(east.getByText(/Hold remains active/)).toBeVisible();
  await click(west, restricted);
  await west.getByText("Review hold release").click();
  await west.getByLabel("Internal justification").fill("Confirmed");
  await click(west, "Approve release");
  await expect(west.getByText("Hold released", { exact: true })).toBeVisible();
  await expect(west.getByText("Legal hold", { exact: true })).toHaveCount(0);
  await click(reporter, "Open mailbox");
  await expect(reporter.getByText("Synthetic authorization")).toHaveCount(0);
  for (const p of [reporter, east, west]) await p.close();
});
