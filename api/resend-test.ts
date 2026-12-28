import { randomUUID } from "node:crypto";
import { lstatSync, readFileSync } from "node:fs";
import { z } from "zod";

// One confirmed tester controls the fictional accounts. Neither the recipient
// nor the sender is ever taken from a browser request.
export const credentialsFile = ".local/resend-test.json";
export const settings = z
  .object({
    to: z
      .email()
      .max(254)
      .refine((v) => !v.toLowerCase().endsWith(".invalid")),
    key: z.string().regex(/^re_[a-zA-Z0-9_-]{16,200}$/),
    enabledAt: z.number().int().positive(),
  })
  .strict();
type Config = z.infer<typeof settings>;

export class TestRecipientMismatch extends Error {}

// Translate only recognized responses. Never print the provider's message,
// which may include the account address, submitted data or other identifiers.
function forbidden(result: unknown, to: string) {
  const { name, message } =
    z
      .object({ name: z.string().optional(), message: z.string().optional() })
      .safeParse(result).data ?? {};
  const logs =
    "Open https://resend.com/logs and check the latest POST /emails response.";
  if (
    /only send testing emails to your own email address/i.test(message ?? "")
  ) {
    const expected = message?.match(/own email address\s*\(([^()\s]+)\)/i)?.[1];
    if (expected === to)
      return Error(
        "Resend 403: Test recipient refused despite an exact match. Check the selected Resend team. " +
          logs,
      );
    const hint =
      expected?.toLowerCase() === to.toLowerCase()
        ? "The address differs in capitalization. Copy its exact spelling from Resend."
        : "Use the email of the Resend account associated with this key. " +
          logs;
    return new TestRecipientMismatch(
      "Resend 403: Test recipient rejected. " + hint,
    );
  }
  if (name === "suspended_api_key")
    return Error("Resend 403: Key suspended. Contact Resend support.");
  if (
    name === "restricted_api_key" ||
    /api key is not active/i.test(message ?? "")
  )
    return Error(
      "Resend 403: Check whether the key is active at https://resend.com/api-keys",
    );
  if (name === "invalid_permission")
    return Error(
      "Resend 403: Check Sending access and sender restrictions at https://resend.com/api-keys",
    );
  if (/domain is not verified|domain .*not verified/i.test(message ?? ""))
    return Error(
      "Resend 403: Sender domain rejected. Check whether this key allows the resend.dev test sender. " +
        logs,
    );
  return Error("Resend 403: Request refused. " + logs);
}

function privateSetting<T>(path: string, schema: z.ZodType<T>): T | undefined {
  if (process.env.VITEST || process.env.NODE_ENV === "test") return;
  try {
    const file = lstatSync(path, { throwIfNoEntry: false });
    if (!file) return;
    if (
      !file.isFile() ||
      file.size > 2048 ||
      (process.platform !== "win32" &&
        (file.mode & 0o077 || file.uid !== process.getuid?.()))
    )
      throw Error();
    return schema.parse(JSON.parse(readFileSync(path, "utf8")));
  } catch {
    throw new Error("Check private email configuration and permissions.");
  }
}

export function testInbox(): Config | undefined {
  return privateSetting(credentialsFile, settings);
}

export const senderFile = ".local/otp-sender.json";
export const senderSettings = z
  .object({
    from: z.literal("no-reply@mail.example.com"),
    enabledAt: z.number().int().positive(),
  })
  .strict();
export const gmailSettings = z
  .object({
    provider: z.literal("gmail"),
    from: z
      .email()
      .max(80)
      .regex(/^[a-z0-9.]+@gmail\.com$/),
    pass: z.string().regex(/^[A-Za-z0-9]{16}$/),
    enabledAt: z.number().int().positive(),
  })
  .strict();
export type GmailSettings = z.infer<typeof gmailSettings>;
export function otpSender() {
  if (process.env.PRIVATE_TEST_SOCKETS !== "true") return;
  return privateSetting(senderFile, senderSettings.or(gmailSettings));
}

export function isDemoMailbox(site: string, address: string) {
  return (
    site === "abc-holdings" &&
    (address === "owner@abc-holdings.invalid" ||
      address === "intake@abc-holdings.invalid")
  );
}

function resend(from: string, to: string, key: string, request: typeof fetch) {
  async function send(subject: string, text: string, id: string) {
    let response: Response;
    try {
      response = await request("https://api.resend.com/emails", {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(7000),
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + key,
          "Idempotency-Key": "speakup-test/" + id,
          "User-Agent": "SpeakUp-Test/1.0",
        },
        body: JSON.stringify({
          from,
          to: [to],
          subject,
          text,
        }),
      });
    } catch {
      throw Error(
        "Cannot confirm delivery. Check the network and Resend dashboard.",
      );
    }
    // Do not echo provider responses. They can contain addresses and other details.
    if (response.status === 401) throw Error("Check your Resend sending key.");
    if (response.status === 429)
      throw Error("Resend rate or plan limit reached. Wait before retrying.");
    const result = await response.json().catch(() => null);
    if (response.status === 403) throw forbidden(result, to);
    if (!response.ok || !z.uuid().safeParse(result?.id).success)
      throw Error("Resend did not confirm acceptance. Check the dashboard.");
  }
  return send;
}
const digits = (s: string) =>
  z
    .string()
    .regex(/^\d{8}$/)
    .parse(s);

// The server selects the sender and the account lookup supplies the destination.
// This path has no fallback to the shared test inbox or local mail.
export function memberMailer(
  config: Config,
  sender: z.infer<typeof senderSettings>,
  request: typeof fetch = fetch,
) {
  const { key } = settings.parse(config);
  const { from, enabledAt } = senderSettings.parse(sender);
  return {
    delivery: "email" as const,
    binding: "member:" + from + ":" + enabledAt + ":" + config.enabledAt + ":",
    signIn(address: string, code: string) {
      const to = z
        .email()
        .max(254)
        .refine((v) => !v.toLowerCase().endsWith(".invalid"))
        .parse(address);
      return resend(
        "InTalent SpeakUp <" + from + ">",
        to,
        key,
        request,
      )(
        "SpeakUp sign-in code",
        "Your SpeakUp sign-in code is " +
          digits(code) +
          ". It expires in 10 minutes. Do not share this code. If you did not request it, ignore this email.",
        randomUUID(),
      );
    },
  };
}

export function testMailer(config: Config, request: typeof fetch = fetch) {
  if (!settings.safeParse(config).success)
    throw Error("Check the Resend account email and sending key.");
  const send = resend(
    "SpeakUp Test <onboarding@resend.dev>",
    config.to,
    config.key,
    request,
  );
  return {
    confirm(code: string) {
      return send(
        "SpeakUp test inbox verification",
        "Enter " +
          digits(code) +
          " in the SpeakUp setup window within 10 minutes. Do not share this code.",
        randomUUID(),
      );
    },
    signIn(code: string, platform = false) {
      return send(
        "SpeakUp test sign-in code",
        "Use " +
          digits(code) +
          (platform
            ? " to sign in to InTalent operations"
            : " to sign in to your test company workspace") +
          " within 10 minutes. Do not share this code.",
        randomUUID(),
      );
    },
    notice(noticeId: string) {
      return send(
        "SpeakUp test workspace update",
        "Sign in to the test workspace to review activity.",
        "notice-" + z.uuid().parse(noticeId),
      );
    },
  };
}
