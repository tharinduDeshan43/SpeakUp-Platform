import { afterAll, afterEach, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { db, mac, scope } from "../api/base";
import * as provider from "../api/resend-test";
import nodemailer from "nodemailer";
import { dispatch } from "../api/outbox";
import { token, defaults } from "../api/base";
import { service } from "../api/service";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
afterAll(() => db.$disconnect());

function fixture() {
  const slug = "otp-" + randomUUID();
  const owner = "owner+" + randomUUID() + "@example.com";
  const data = {
    slug,
    email: owner.toUpperCase(),
    admin: "Sample",
    name: "Fictional Services",
    country: "LK",
    industry: "QA",
    language: "en",
    size: 15,
    phone: "000",
    currency: "USD",
    website: "",
    registration: "",
    address: "Street",
    trading: "",
  };
  const config = {
    to: "legacy@example.com",
    key: "re_" + randomUUID(),
    enabledAt: Date.now() - 3000,
  };
  const sender = {
    from: "no-reply@mail.example.com" as const,
    enabledAt: Date.now(),
  };
  vi.stubEnv("PRIVATE_TEST_SOCKETS", "true");
  const inbox = vi.spyOn(provider, "testInbox").mockReturnValue(config);
  const mode = vi.spyOn(provider, "otpSender").mockReturnValue(sender);
  const post = vi.fn(async (_url: string, _init: RequestInit) =>
    Response.json({ id: randomUUID() }),
  );
  vi.stubGlobal("fetch", post);
  const request = (email = owner, site = slug) =>
    service("staff", "challenge", {
      slug: site,
      email,
      to: "wrong@example.com",
      from: "wrong@example.com",
    });
  const message = () => JSON.parse(String(post.mock.lastCall?.[1].body));
  const digits = () => message().text.match(/\b\d{8}\b/)[0];
  const sign = async (email: string, code: string) => {
    let cookie = "";
    await service(
      "staff",
      "login",
      { slug, email, code },
      "",
      (s) => (cookie = s),
    );
    return cookie;
  };
  return {
    slug,
    owner,
    data,
    config,
    sender,
    inbox,
    mode,
    post,
    request,
    message,
    digits,
    sign,
  };
}
it("delivers company codes via Gmail TLS while preserving the operator channel", async () => {
  const { config, post, mode, request, owner, data, sign, slug, inbox } =
    fixture();
  const sender = provider.gmailSettings.parse({
    provider: "gmail",
    from: "fixture" + "@" + "gmail.com",
    pass: randomUUID().replaceAll("-", "").slice(0, 16),
    enabledAt: Date.now(),
  });
  mode.mockReturnValue(sender);
  const sendMail = vi.fn(async (_mail: { text: string; html: string }) => ({
    accepted: [owner],
  }));
  const close = vi.fn();
  const smtp = vi
    .spyOn(nodemailer, "createTransport")
    .mockReturnValue({ sendMail, close } as unknown as ReturnType<
      typeof nodemailer.createTransport
    >);
  expect(await service("staff", "email-mode", {})).toEqual({ personal: true });
  await service("staff", "register", data);
  expect(await request()).toEqual({ requested: true, delivery: "email" });
  expect(smtp).toHaveBeenCalledWith(
    expect.objectContaining({
      host: "smtp.gmail.com",
      secure: true,
      port: 465,
      auth: { user: sender.from, pass: sender.pass },
      tls: expect.objectContaining({
        rejectUnauthorized: true,
        servername: "smtp.gmail.com",
      }),
      logger: false,
      debug: false,
    }),
  );
  const msg = sendMail.mock.calls[0][0];
  expect(msg).toMatchObject({
    from: sender.from,
    to: owner,
    subject: "SpeakUp sign-in code",
  });
  for (const value of [config.to, sender.pass, slug, data.name]) {
    expect(msg.text).not.toContain(value);
    expect(msg.html).not.toContain(value);
  }
  const code = msg.text.match(/\b\d{8}\b/)![0];
  expect(msg.html).toContain(code);
  expect(msg.html).not.toContain("href=");
  expect(await sign(owner, code)).toBeTruthy();
  await expect(sign(owner, code)).rejects.toMatchObject({ status: 401 });
  expect(existsSync(".local/mail/" + mac(slug + ":" + owner) + ".txt")).toBe(
    false,
  );
  expect(post).not.toHaveBeenCalled();
  await service("platform", "challenge", {
    email: "platform@platform.invalid",
  });
  expect(JSON.parse(String(post.mock.lastCall?.[1].body)).to).toEqual([
    config.to,
  ]);
  expect(sendMail).toHaveBeenCalledTimes(1);
  inbox.mockReturnValue(undefined);
  expect(await service("staff", "email-mode", {})).toEqual({ personal: true });
  sendMail.mockRejectedValueOnce(new Error(sender.pass));
  await expect(request()).rejects.toMatchObject({
    status: 503,
    message: "Email delivery unavailable. Please request a new code later.",
  });
  const failed = sendMail.mock.calls[1][0].text.match(/\b\d{8}\b/)![0];
  await expect(sign(owner, failed)).rejects.toMatchObject({ status: 401 });
  expect(post).toHaveBeenCalledTimes(1);
  expect(close).toHaveBeenCalledTimes(2);
  expect(
    provider.gmailSettings.safeParse({ ...sender, from: owner }).success,
  ).toBe(false);
  expect(
    provider.gmailSettings.safeParse({ ...sender, host: "example.com" })
      .success,
  ).toBe(false);
  expect(
    provider.gmailSettings.safeParse({ ...sender, pass: "bad" }).success,
  ).toBe(false);
});
it("routes each company account to its own inbox and keeps sign-in codes single-use", async () => {
  const { slug, owner, data, config, post, request, message, digits, sign } =
    fixture();
  expect(await service("staff", "email-mode", {})).toEqual({ personal: true });
  await service("staff", "register", data);
  expect(post).not.toHaveBeenCalled();
  const receipt = { requested: true, delivery: "email" };
  expect(await request(" " + owner.toUpperCase() + " ")).toEqual(receipt);
  expect(post.mock.calls[0][0]).toBe("https://api.resend.com/emails");
  expect(message()).toMatchObject({
    from: "InTalent SpeakUp <no-reply@mail.example.com>",
    to: [owner],
    subject: "SpeakUp sign-in code",
  });
  for (const hidden of [
    config.to,
    config.key,
    slug,
    data.name,
    "wrong@example.com",
  ])
    expect(JSON.stringify(message())).not.toContain(hidden);
  expect(existsSync(".local/mail/" + mac(slug + ":" + owner) + ".txt")).toBe(
    false,
  );
  const code = digits();
  expect(message().html).toContain(code);
  const cookie = await sign(owner, code);
  await expect(sign(owner, code)).rejects.toMatchObject({ status: 401 });
  const invite = (email: string, role = "Intake") =>
    service(
      "staff",
      "manage",
      { action: "invite", name: "Test member", role, email },
      cookie,
    );
  await expect(invite("test@team.invalid")).rejects.toMatchObject({
    status: 400,
  });
  for (const [role, domain] of [
    ["Intake", "gmail.com"],
    ["Independent", "outlook.com"],
    ["Investigator", "company.example"],
  ]) {
    const address = "synthetic-" + randomUUID() + "@" + domain;
    await invite(address, role);
    expect(await request(address)).toEqual(receipt);
    expect(message().to).toEqual([address]);
    expect(await sign(address, digits())).toBeTruthy();
  }
  expect(post).toHaveBeenCalledTimes(4);
  expect(await request("unknown@example.org")).toEqual(receipt);
  expect(await request(owner, "other-" + randomUUID())).toEqual(receipt);
  const { id: tenant } = await db.directory.findUniqueOrThrow({
    where: { slug },
  });
  await scope(tenant, (tx) =>
    tx.member.updateMany({
      where: { tenant, email: owner },
      data: { active: false },
    }),
  );
  expect(await request(owner)).toEqual(receipt);
  expect(post).toHaveBeenCalledTimes(4);
});
it("queues opt-in invitations, checks live access and sends generic case updates without disclosing reports", async () => {
  const { owner, data, mode, request, sign, slug } = fixture();
  vi.stubEnv("TEST_PREVIEW_HOST", "preview.example.invalid");
  mode.mockReturnValue(
    provider.gmailSettings.parse({
      provider: "gmail",
      from: "fixture" + "@" + "gmail.com",
      pass: randomUUID().replaceAll("-", "").slice(0, 16),
      enabledAt: Date.now(),
    }),
  );
  const sent: { to: string; text: string; subject: string; html: string }[] =
    [];
  const sendMail = vi.fn(async (mail: (typeof sent)[number]) => {
    sent.push(mail);
    return { accepted: [mail.to] };
  });
  vi.spyOn(nodemailer, "createTransport").mockReturnValue({
    sendMail,
    close: vi.fn(),
  } as unknown as ReturnType<typeof nodemailer.createTransport>);
  const signIn = async (email: string) => {
    await request(email);
    return sign(email, sent.at(-1)!.text.match(/\b\d{8}\b/)![0]);
  };
  await service("staff", "register", data);
  const cookie = await signIn(owner);
  const tenant = cookie.split(".")[0];
  const admin = (op: string, b: any = {}) => service("staff", op, b, cookie);
  const invite = async (email: string, emailInvite: boolean) => {
    await admin("manage", {
      action: "invite",
      role: "Intake",
      name: "Private officer",
      email,
      emailInvite,
    });
    return (await admin("me")).members.find((m: any) => m.email === email)
      .id as string;
  };
  const first = randomUUID() + "@example.com";
  const id = await invite(first, true);
  const job = async (userId: string) =>
    scope(tenant, (tx) =>
      tx.notice.findFirst({ where: { tenant, userId, ref: null } }),
    );
  const invitation = await job(id);
  expect(invitation?.emailRequested).toBe(true);
  expect((await admin("me")).invitationStatus[id]).toBe("Queued");
  await expect(
    admin("manage", { action: "resend-invite", id }),
  ).rejects.toMatchObject({ status: 409 });
  expect(sent).toHaveLength(1);
  sendMail.mockRejectedValueOnce(Error("Synthetic unavailable"));
  await dispatch(tenant, invitation!.id);
  expect((await admin("me")).invitationStatus[id]).toBe("Retrying");
  await scope(tenant, (tx) =>
    tx.notice.updateMany({
      where: { tenant, userId: id },
      data: { retry: new Date(0) },
    }),
  );
  await dispatch(tenant, invitation!.id);
  await dispatch(tenant, invitation!.id);
  expect(sent).toHaveLength(2);
  expect(sent[1].to).toBe(first);
  const url = "https://preview.example.invalid/speakup-test/company";
  for (const body of [sent[1].text, sent[1].html]) {
    expect(body).toContain(url);
    expect(body).toContain(slug);
    expect(body).not.toContain(data.name);
    expect(body).not.toContain(owner);
  }
  expect(sent[1].html).toContain(`href="${url}"`);
  expect((await admin("me")).invitationStatus[id]).toBe(
    "Accepted by mail server",
  );
  await signIn(first);
  await expect(
    admin("manage", { action: "resend-invite", id }),
  ).rejects.toThrow();
  const second = await invite(randomUUID() + "@example.org", false);
  expect(await job(second)).toBeNull();
  await admin("manage", { action: "resend-invite", id: second });
  const pending = await job(second);
  await admin("manage", { action: "revoke", id: second });
  await dispatch(tenant, pending!.id);
  expect(sent).toHaveLength(3);
  await admin("manage", {
    action: "save",
    step: 12,
    draft: {
      ...defaults,
      privacy: "Test only",
      policy: "Fixture",
      external: "Fixture",
    },
  });
  const { ref } = await admin("test", {
    category: "Theft",
    secret: token(),
    description: "Confidential synthetic text",
    mode: "Anonymous",
  });
  const alert = await scope(tenant, (tx) =>
    tx.notice.findFirstOrThrow({ where: { tenant, ref, userId: id } }),
  );
  await dispatch(tenant, alert.id);
  expect(sent[3]).toMatchObject({
    to: first,
    subject: "Workspace update",
    text: expect.stringContaining(
      "Sign in to your workspace to review activity.",
    ),
    html: expect.stringContaining(`href="${url}"`),
  });
  expect(sent[3].text).toContain(url);
  for (const sensitive of [
    ref,
    slug,
    data.name,
    "Confidential",
    "Theft",
    owner,
  ])
    expect(JSON.stringify(sent[3])).not.toContain(sensitive);
  expect(sent).toHaveLength(4);
});
it("fails closed before activation, on rotation and on rejected delivery", async () => {
  const {
    slug,
    owner,
    data,
    mode,
    inbox,
    sender,
    request,
    post,
    sign,
    digits,
    config,
  } = fixture();
  mode.mockReturnValue(undefined);
  expect(await service("staff", "email-mode", {})).toEqual({ personal: false });
  await expect(service("staff", "register", data)).rejects.toMatchObject({
    status: 503,
  });
  expect(await db.directory.findUnique({ where: { slug } })).toBeNull();
  await expect(request()).rejects.toMatchObject({ status: 400 });
  mode.mockReturnValue(sender);
  await expect(
    service("staff", "register", { ...data, email: "new@fixture.invalid" }),
  ).rejects.toMatchObject({ status: 400 });
  await expect(
    service("platform", "challenge", { email: owner }),
  ).rejects.toMatchObject({ status: 400 });
  await service("staff", "register", data);
  post.mockResolvedValueOnce(
    Response.json({ message: config.key }, { status: 403 }),
  );
  await expect(request()).rejects.toMatchObject({ status: 503 });
  await expect(sign(owner, digits())).rejects.toMatchObject({ status: 401 });
  await request();
  mode.mockReturnValue({ ...sender, enabledAt: sender.enabledAt + 1 });
  await expect(sign(owner, digits())).rejects.toMatchObject({ status: 401 });
  inbox.mockReturnValue(undefined);
  await expect(request()).rejects.toMatchObject({ status: 503 });
  expect(post).toHaveBeenCalledTimes(2);
  expect(existsSync(".local/mail/" + mac(slug + ":" + owner) + ".txt")).toBe(
    false,
  );
});
it("limits a destination across workspaces and rejects malformed or multiple recipients", async () => {
  const { request, owner, post } = fixture();
  for (const bad of [
    "a@b.com,other@example.org",
    "bad@",
    "who@example.org\r\nBcc:other@example.org",
  ]) {
    await expect(request(bad)).rejects.toThrow();
  }
  for (let i = 0; i < 5; i++) await request(owner, "missing-" + randomUUID());
  await expect(request(owner, "missing-" + randomUUID())).rejects.toMatchObject(
    { status: 429 },
  );
  expect(post).not.toHaveBeenCalled();
});
