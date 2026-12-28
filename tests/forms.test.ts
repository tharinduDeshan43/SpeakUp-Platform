import { it, expect, afterAll } from "vitest";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { service } from "../api/service";
import { challenge, login } from "../api/accounts";
import { db, defaults, token, mac } from "../api/base";

afterAll(async () => {
  await db.$disconnect();
});
it("disables billing and allows independent, uncapped forms only for the owner", async () => {
  const slug = "forms-" + randomUUID();
  const address = (who: string) => who + "@" + slug + ".invalid";
  const sign = async (who: string) => {
    const email = address(who);
    await challenge(slug, email);
    const code = (
      await readFile(".local/mail/" + mac(slug + ":" + email) + ".txt", "utf8")
    ).split("\n")[1];
    const session = await login(slug, email, code);
    return (op: string, b: Record<string, unknown> = {}) =>
      service("staff", op, b, session);
  };
  await service("staff", "register", {
    slug,
    email: address("owner"),
    admin: "Owner",
    name: "Test forms",
    country: "LK",
    industry: "QA",
    language: "en",
    size: 2500000,
    phone: "000",
    currency: "USD",
    website: "",
    registration: "",
    address: "Street",
    trading: "",
  });
  const owner = await sign("owner");
  const me = await owner("me");
  expect(me.workspace).toMatchObject({
    plan: "Free",
    billing: "Free",
    trialEnds: null,
    version: 0,
  });
  for (const op of ["plans", "billing", "price", "confirm-transfer"])
    await expect(owner(op)).rejects.toMatchObject({ status: 404 });
  await expect(service("market", "plans", {})).rejects.toMatchObject({
    status: 404,
  });
  const invite = async (role: string) => {
    const name = role.toLowerCase();
    await owner("manage", {
      action: "invite",
      name,
      role,
      email: address(name),
    });
    return sign(name);
  };
  const intake = await invite("Intake");
  await invite("Independent");
  const create = { action: "create-form", slug: "safety", name: "Safety" };
  await expect(intake("manage", create)).rejects.toMatchObject({ status: 403 });
  await owner("manage", create);
  await expect(owner("manage", create)).rejects.toThrow();
  const portal = (
    op: string,
    form: string,
    body: Record<string, unknown> = {},
  ) => service("portal", op, { slug, form, ...body });
  await expect(portal("site", "safety")).rejects.toMatchObject({ status: 404 });
  const draft = {
    ...defaults,
    privacy: "Notice",
    policy: "Policy",
    external: "External",
    welcome: "Safety first",
  };
  await owner("manage", { action: "save", step: 12, form: "safety", draft });
  const sample = {
    category: "Theft",
    mode: "Anonymous",
    description: "Fictional item",
  };
  const publish = (form: string) =>
    owner("manage", { action: "publish", form });
  await owner("test", { form: "safety", ...sample, secret: token() });
  await publish("safety");
  expect((await portal("site", "safety")).config.welcome).toBe("Safety first");
  await expect(portal("site", "")).rejects.toMatchObject({ status: 404 });
  await expect(
    service("portal", "site", { slug: "gulf-services", form: "safety" }),
  ).rejects.toMatchObject({ status: 404 });
  await owner("manage", {
    ...create,
    form: "safety",
    copy: true,
    slug: "ethics",
    name: "Ethics",
  });
  await expect(publish("ethics")).rejects.toThrow("test report");
  await owner("manage", {
    action: "save",
    step: 12,
    form: "ethics",
    draft: { ...draft, welcome: "Ethics only" },
  });
  await owner("test", { form: "ethics", ...sample, secret: token() });
  await publish("ethics");
  expect((await portal("site", "ethics")).config.welcome).toBe("Ethics only");
  expect((await portal("site", "safety")).config.welcome).toBe("Safety first");
  expect((await owner("qr", { form: "safety" })).url).toContain(
    "/" + slug + "/form/safety",
  );
  const submission = { ...sample, version: 1, secret: token() };
  const { ref } = await portal("report", "safety", submission);
  expect((await intake("me")).cases).toContainEqual(
    expect.objectContaining({ ref, form: "safety" }),
  );
  const box = { ref, secret: submission.secret };
  await portal("mail", "safety", box);
  await expect(portal("mail", "ethics", box)).rejects.toMatchObject({
    status: 401,
  });
  await expect(portal("report", "ethics", submission)).rejects.toMatchObject({
    status: 409,
  });
  expect((await owner("me")).workspace.tested).toBe(false);
  await publish("safety");
  expect((await portal("report", "safety", submission)).ref).toBe(ref);
  expect((await portal("site", "ethics")).version).toBe(1);
  await expect(
    portal("report", "safety", { ...submission, secret: token() }),
  ).rejects.toMatchObject({ status: 409 });
  for (let i = 0; i < 30; i++)
    await owner("manage", {
      ...create,
      slug: "report-" + i,
      name: "Report " + i,
    });
  expect((await owner("me")).forms).toHaveLength(33);
});
