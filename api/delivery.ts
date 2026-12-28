import nodemailer from "nodemailer";
import { gmailSettings, otpSender, type GmailSettings } from "./resend-test";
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
          (site === "speakup" ? "SpeakUp" : slug.parse(site)) +
          " within ten minutes. Do not share this code. Ignore this email if you did not request it.",
      );
    },
    invite(to: string, site: string, url: string) {
      return deliver(
        to,
        "SpeakUp team invitation",
        "You have been invited to a SpeakUp test workspace.\n\nOpen " +
          url +
          "\nEnter the company site " +
          slug.parse(site) +
          " and this email address. Choose Request code, then sign in with the code sent to you.\n\nIf you did not expect this invitation, ignore it. Never share your code.",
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

// A fixed Gmail endpoint prevents routing the App Password to an arbitrary SMTP host.
export function gmailTransport(input: GmailSettings) {
  const { from, pass } = gmailSettings.parse(input);
  const host = "smtp.gmail.com";
  return nodemailer.createTransport({
    ...timeouts,
    host,
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 7000,
    port: 465,
    secure: true,
    tls: {
      minVersion: "TLSv1.2",
      rejectUnauthorized: true,
      servername: host,
    },
    auth: { user: from, pass },
    logger: false,
    debug: false,
  });
}

// Only the host configuration supplies the origin. The recipient comes from live membership.
export async function workspaceEmail(to: string, invitationSite?: string) {
  const sender = otpSender(),
    host = env.TEST_PREVIEW_HOST;
  check(
    env.PRIVATE_TEST_SOCKETS === "true" &&
      host &&
      /^[a-z0-9][a-z0-9.-]*\.[a-z]+$/.test(host) &&
      sender &&
      "provider" in sender &&
      !email.parse(to).endsWith(".invalid"),
    "Delivery unavailable.",
    503,
  );
  const transport = gmailTransport(sender);
  try {
    const mail = messages(transport, sender.from);
    if (invitationSite)
      await mail.invite(
        to,
        invitationSite,
        "https://" + host + "/speakup-test/company",
      );
    else await mail.update(to);
  } finally {
    transport.close();
  }
}
export function gmailChannel(sender: GmailSettings) {
  return {
    delivery: "email" as const,
    binding: "gmail:" + sender.from + ":" + sender.enabledAt + ":",
    async signIn(address: string, code: string) {
      const to = email.parse(address);
      check(!to.endsWith(".invalid"), "Invalid delivery destination.", 400);
      const transport = gmailTransport(sender);
      try {
        // Never include a user-supplied workspace name or report information.
        await messages(transport, sender.from).signIn(to, "speakup", code);
      } finally {
        transport.close();
      }
    },
  };
}
