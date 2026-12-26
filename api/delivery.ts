import nodemailer from "nodemailer";
import { check, email, env, slug } from "./base";
import { z } from "zod";
import { mkdir, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";

type Transport = Pick<
  ReturnType<typeof nodemailer.createTransport>,
  "sendMail"
>;
// Keep the email interface narrow. It accepts no case content, references or reporter data.
export function messages(transport: Transport, sender: string) {
  const from = email.parse(sender);
  async function deliver(to: string, subject: string, text: string) {
    const address = email.parse(to);
    const result = await transport.sendMail({
      from,
      to: address,
      subject,
      text,
      disableUrlAccess: true,
      disableFileAccess: true,
    });
    check(
      result.accepted?.length === 1 &&
        String(result.accepted[0]).toLowerCase() === address,
      "Delivery unavailable.",
      503,
    );
  }
  return {
    signIn(to: string, site: string, code: string) {
      const digits = z
        .string()
        .regex(/^\d{8}$/)
        .parse(code);
      return deliver(
        to,
        "SpeakUp sign-in code",
        "Use " +
          digits +
          " to sign in to " +
          slug.parse(site) +
          " within ten minutes. Do not share this code. Ignore this email if you did not request it.",
      );
    },
    update(to: string) {
      return deliver(
        to,
        "Workspace update",
        "Sign in to your workspace to review activity.",
      );
    },
  };
}
const timeouts = {
  connectionTimeout: 2000,
  greetingTimeout: 3000,
  socketTimeout: 4000,
};
export const mailMode = z
  .enum(["file", "mailpit"])
  .parse(env.MAIL_SINK || "file");
export const localMail =
  mailMode === "mailpit"
    ? messages(
        nodemailer.createTransport({
          host: env.COMPOSE_LOCAL === "true" ? "mailpit" : "127.0.0.1",
          port: z.coerce
            .number()
            .int()
            .min(1)
            .max(65535)
            .parse(env.MAILPIT_PORT || 1025),
          ...timeouts,
        }),
        "no-reply@speakup.invalid",
      )
    : undefined;

// The Notice table is the durable queue. A test sink never contacts the recipient.
export async function captureNotice(address: string) {
  if (localMail) return localMail.update(address);
  const to = email.parse(address);
  const folder = ".local/notifications";
  await mkdir(folder, { recursive: true, mode: 0o700 });
  await writeFile(
    folder + "/" + randomUUID() + ".json",
    JSON.stringify({
      to,
      subject: "Workspace update",
      text: "Sign in to your workspace to review activity.",
    }),
    { flag: "wx", mode: 0o600 },
  );
}

// Used by a future reviewed deployment entry point only. No environment flag
// in the current application can activate external delivery.
export function reviewedSMTP(input: {
  host: string;
  from: string;
  user: string;
  pass: string;
}) {
  const host = z.hostname().parse(input.host);
  check(input.user && input.pass, "Missing SMTP credentials.", 500);
  return messages(
    nodemailer.createTransport({
      ...timeouts,
      host,
      port: 465,
      secure: true,
      tls: {
        minVersion: "TLSv1.2",
        rejectUnauthorized: true,
        servername: host,
      },
      auth: { user: input.user, pass: input.pass },
      logger: false,
      debug: false,
    }),
    input.from,
  );
}
