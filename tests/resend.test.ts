import { it, expect, afterEach, afterAll, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { statSync } from "node:fs";
import * as provider from "../api/resend-test";
import { verifyInbox } from "../scripts/resend-setup.mjs";
import { db, mac, scope, token } from "../api/base";
import { challenge, login } from "../api/accounts";
import { dispatch } from "../api/outbox";
import { service } from "../api/service";

const slug = "abc-holdings";
const owner = "owner@abc-holdings.invalid";
const intake = "intake@abc-holdings.invalid";
const config = {
  to: "tester@example.com",
  key: "re_" + randomUUID(),
  enabledAt: Date.now() - 60000,
};
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
afterAll(() => db.$disconnect());

function capture() {
  const post = vi.fn(async (_url: string, _init: RequestInit) =>
    Response.json({ id: randomUUID() }),
  );
  vi.stubGlobal("fetch", post);
  return post;
}

it("requires explicit consent and a valid verification code before saving settings", async () => {
  const post = capture();
  const ask = (accept: string, valid: boolean) => {
    let index = 0;
    return async (_prompt: string, secret: boolean) => {
      const current = index++;
      if (current === 2 || current === 3) expect(secret).toBe(true);
      if (current === 3) {
        const text = JSON.parse(String(post.mock.lastCall?.[1].body)).text;
        return valid ? text.match(/\d{8}/)[0] : "00000000";
      }
      return [config.to, accept, config.key, "", "ENABLE"][current];
    };
  };
  expect(await verifyInbox(ask("NO", true))).toBeUndefined();
  expect(post).not.toHaveBeenCalled();
  await expect(verifyInbox(ask("YES", false))).rejects.toThrow("expired");
  expect(await verifyInbox(ask("YES", true))).toMatchObject({
    to: config.to,
    key: config.key,
  });
  expect(post).toHaveBeenCalledTimes(2);
});

it("allows a single explicitly approved correction after a rejected inbox", async () => {
  const post = capture();
  for (const confirm of ["NO", "YES"]) {
    post.mockClear();
    post.mockResolvedValueOnce(
      Response.json(
        {
          name: "validation_error",
          message:
            "You can only send testing emails to your own email address (tester@example.com).",
        },
        { status: 403 },
      ),
    );
    const inputs = [
      "Tester@example.com",
      "YES",
      config.key,
      config.to,
      confirm,
    ];
    const saved = await verifyInbox(async (prompt: string) => {
      expect(prompt).not.toContain(config.key);
      if (prompt.includes("corrected Resend"))
        expect(prompt).toContain("capitalization");
      if (inputs.length) return inputs.shift()!;
      if (prompt.includes("8-digit"))
        return JSON.parse(String(post.mock.lastCall?.[1].body)).text.match(
          /\d{8}/,
        )[0];
      return "ENABLE";
    });
    if (confirm === "YES") {
      expect(saved?.to).toBe(config.to);
      expect(post).toHaveBeenCalledTimes(2);
      expect(JSON.parse(String(post.mock.lastCall?.[1].body)).to).toEqual([
        config.to,
      ]);
    } else {
      expect(saved).toBeUndefined();
      expect(post).toHaveBeenCalledTimes(1);
    }
  }
});

it("distinguishes 403 causes without leaking provider details or retrying", async () => {
  for (const [name, message, hint] of [
    [
      "validation_error",
      "You can only send testing emails to your own email address (private@example.com).",
      "Test recipient rejected",
    ],
    ["invalid_permission", "blocked", "Sending access"],
    ["restricted_api_key", "blocked", "active"],
    ["suspended_api_key", "blocked", "suspended"],
    [
      "validation_error",
      "The example.com domain is not verified.",
      "Sender domain rejected",
    ],
    ["other", "unknown", "resend.com/logs"],
  ]) {
    const post = vi.fn(async () =>
      Response.json({ name, message: message + config.key }, { status: 403 }),
    );
    const error = await provider
      .testMailer(config, post)
      .confirm("12345678")
      .catch((err: Error) => err.message);
    expect(error).toContain(hint);
    expect(error).not.toContain(config.key);
    expect(error).not.toContain("private@example.com");
    expect(post).toHaveBeenCalledTimes(1);
  }
});

it("limits external routing to the two demo aliases and sends only a generic idempotent alert", async () => {
  expect(provider.testInbox()).toBeUndefined();
  expect(provider.isDemoMailbox(slug, owner)).toBe(true);
  expect(provider.isDemoMailbox(slug, intake)).toBe(true);
  expect(provider.isDemoMailbox("platform", owner)).toBe(false);
  expect(provider.isDemoMailbox("another", intake)).toBe(false);
  expect(provider.isDemoMailbox(slug, config.to)).toBe(false);
  const post = capture();
  const id = randomUUID();
  const mail = provider.testMailer(config);
  await mail.notice(id);
  await mail.notice(id);
  for (const [url, req] of post.mock.calls) {
    expect(url).toBe("https://api.resend.com/emails");
    expect(req.redirect).toBe("error");
    expect(req.headers).toMatchObject({
      Authorization: "Bearer " + config.key,
      "Idempotency-Key": "speakup-test/notice-" + id,
    });
    expect(JSON.parse(String(req.body))).toEqual({
      from: "SpeakUp Test <onboarding@resend.dev>",
      to: [config.to],
      subject: "SpeakUp test workspace update",
      text: "Sign in to the test workspace to review activity.",
      html: expect.stringContaining(
        "Sign in to the test workspace to review activity.",
      ),
    });
    expect(JSON.parse(String(req.body)).html).not.toContain("href=");
  }
});

it("does not expose provider responses or accept unconfirmed delivery", async () => {
  for (const status of [200, 401, 403, 429, 500]) {
    const mail = provider.testMailer(config, async () =>
      Response.json({ message: config.key }, { status }),
    );
    await expect(mail.signIn("12345678")).rejects.toThrow(/Resend/);
    await expect(mail.signIn("12345678")).rejects.not.toThrow(config.key);
  }
});

it("delivers only to the confirmed inbox, with no local copy, and consumes the sign-in code", async () => {
  const post = capture();
  const setting = vi.spyOn(provider, "testInbox").mockReturnValue(config);
  const path = ".local/mail/" + mac(slug + ":" + owner) + ".txt";
  const before = statSync(path, { throwIfNoEntry: false })?.mtimeMs;
  const response = await challenge(slug, owner);
  expect(response).toEqual({ requested: true, delivery: "resend-test" });
  expect(statSync(path, { throwIfNoEntry: false })?.mtimeMs).toBe(before);
  expect(post).toHaveBeenCalledTimes(1);
  const body = JSON.parse(String(post.mock.calls[0][1].body));
  expect(body.to).toEqual([config.to]);
  expect(body.text).not.toContain(owner);
  const code = body.text.match(/\d{8}/)[0];
  setting.mockReturnValue(undefined);
  await expect(login(slug, owner, code)).rejects.toMatchObject({ status: 401 });
  setting.mockReturnValue(config);
  await expect(login(slug, owner, code)).resolves.toBeTruthy();
  await expect(login(slug, owner, code)).rejects.toMatchObject({ status: 401 });
});

it("requires the verified email channel for both hosted surfaces, including non-ABC fixtures", async () => {
  vi.stubEnv("PRIVATE_TEST_SOCKETS", "true");
  const setting = vi.spyOn(provider, "testInbox").mockReturnValue(config);
  const post = capture();
  for (const [site, address] of [
    ["platform", "platform@platform.invalid"],
    ["ceylon-technologies", "owner@ceylon-technologies.invalid"],
  ]) {
    const path = ".local/mail/" + mac(site + ":" + address) + ".txt";
    const before = statSync(path, { throwIfNoEntry: false })?.mtimeMs;
    const result = await challenge(site, address);
    expect(result).toEqual({ requested: true, delivery: "resend-test" });
    expect(statSync(path, { throwIfNoEntry: false })?.mtimeMs).toBe(before);
    const msg = JSON.parse(String(post.mock.lastCall?.[1].body));
    expect(msg.to).toEqual([config.to]);
    expect(msg.text).toContain(
      site === "platform" ? "InTalent operations" : "company workspace",
    );
    const code = msg.text.match(/\d{8}/)[0];
    expect(msg.html).toContain(code);
    expect(msg.html).toContain(
      site === "platform" ? "InTalent operations" : "company workspace",
    );
    setting.mockReturnValue(undefined);
    await expect(login(site, address, code)).rejects.toMatchObject({
      status: 503,
    });
    await expect(challenge(site, address)).rejects.toMatchObject({
      status: 503,
    });
    setting.mockReturnValue(config);
    await expect(login(site, address, code)).resolves.toBeTruthy();
  }
  const missing = await challenge("platform", "missing@platform.invalid");
  expect(missing).toEqual({ requested: true, delivery: "resend-test" });
  expect(post).toHaveBeenCalledTimes(2);
});

it("invalidates a failed delivery and never echoes the provider error", async () => {
  vi.spyOn(provider, "testInbox").mockReturnValue(config);
  const post = capture();
  post.mockResolvedValueOnce(
    Response.json({ message: config.key }, { status: 403 }),
  );
  await expect(challenge(slug, intake)).rejects.toMatchObject({ status: 503 });
  const code = JSON.parse(String(post.mock.calls[0][1].body)).text.match(
    /\d{8}/,
  )[0];
  await expect(login(slug, intake, code)).rejects.toMatchObject({
    status: 401,
  });
});

it("dispatches a new authorized intake alert without any report fields", async () => {
  const post = capture();
  vi.spyOn(provider, "testInbox").mockReturnValue(config);
  const { id: tenant } = await db.directory.findUniqueOrThrow({
    where: { slug },
  });
  const report = {
    slug,
    category: "Other concerns",
    secret: token(),
    description: "Fictional confidential concern",
    mode: "Anonymous",
  };
  const { ref } = await service("portal", "report", report);
  const notice = await scope(tenant, async (tx) => {
    const user = await tx.member.findFirstOrThrow({
      where: { tenant, email: intake },
    });
    return tx.notice.findFirstOrThrow({
      where: { tenant, ref, userId: user.id },
    });
  });
  await dispatch(tenant, notice.id);
  await dispatch(tenant, notice.id);
  expect(post).toHaveBeenCalledTimes(1);
  const data = String(post.mock.calls[0][1].body);
  for (const value of [
    ref,
    report.secret,
    report.description,
    report.category,
    intake,
  ])
    expect(data).not.toContain(value);
});
