import {
  db,
  check,
  slug,
  email,
  seal,
  str,
  read,
  settings,
  scope,
  serialize,
  Surface,
  origins,
  handler,
  audit,
  mac,
  limit,
} from "./base";
import { subscriptionsEnabled } from "../shared/features";
import { formKey, formState } from "./forms";
import { readiness } from "./compliance";
import { reportSummary } from "./report-summary";
import { billing, confirmTransfer } from "./billing";
import {
  register,
  challenge,
  login,
  authorized,
  manage,
  memberEmailEnabled,
  invitationKind,
  invitationsEnabled,
} from "./accounts";
import { handle, visible, mailbox, submit, recovery } from "./cases";
import { campaigns, respond, ethics } from "./programs";
import { enabled, uploadsEnabled } from "./evidence";
import { continuesMailboxUpload } from "./upload-parts";
import { chatTag, verifiedPoll } from "./chat";
import { localMail } from "./delivery";
import { testInbox } from "./resend-test";
import { checkoutClient } from "./stripe";
import { z } from "zod";
import QR from "qrcode";
const prices = () => db.price.findMany({ orderBy: { cap: "asc" } });
export async function service(
  surface: Surface,
  op: string,
  b: any,
  session = "",
  set = (s: string) => {},
): Promise<any> {
  if (
    !subscriptionsEnabled &&
    ["billing", "confirm-transfer", "price", "plans"].includes(op)
  )
    check(false, "Subscriptions are disabled.", 404);
  if (op === "health") {
    await db.$queryRaw`SELECT 1`;
    const revision = process.env.SPEAKUP_REVISION;
    return revision && /^[a-f0-9]{40}$/.test(revision)
      ? {
          healthy: true,
          revision,
          evidenceEnabled: uploadsEnabled,
          evidenceScannerReady: enabled,
          invitationsEnabled: invitationsEnabled(),
        }
      : { healthy: true };
  }
  if (op === "chat")
    check(verifiedPoll(surface, b, session), "Reopen this conversation.", 403);
  if (surface === "market") {
    if (op === "plans") return prices();
    if (op === "contact") {
      const d = z
        .object({
          kind: z.enum(["Demo", "Contact", "Partner", "Support"]),
          name: str(),
          email,
          message: str(2500),
        })
        .parse(b);
      await db.inquiry.create({
        data: { kind: d.kind, detail: seal("inquiry", JSON.stringify(d)) },
      });
      return { received: true };
    }
    check(false, "Unknown route.", 404);
  }
  if (surface === "portal") {
    const site = slug.parse(b.slug);
    const dir = await db.directory.findUnique({ where: { slug: site } });
    check(dir, "Reporting website unavailable.", 404);
    const tenant = dir.id;
    if (op === "mail" && !continuesMailboxUpload(tenant, b))
      await limit("mail:" + tenant + String(b.ref).toUpperCase().trim(), 45);
    return scope(tenant, async (tx) => {
      await serialize(tx, tenant);
      const workspace = await tx.workspace.findUnique({ where: { tenant } });
      check(workspace, "Reporting website unavailable.", 404);
      const w = await formState(tx, workspace, formKey(b.form));
      check(w.published, "Reporting website unavailable.", 404);
      if (op === "site")
        return {
          name: "formName" in w ? w.name + " · " + w.formName : w.name,
          version: w.version,
          config: settings.parse(w.published),
          enabled: uploadsEnabled,
          scannerReady: enabled,
        };
      if (op === "report") return submit(tx, tenant, b);
      if (op === "chat") return mailbox(tx, tenant, b, true);
      if (op === "mail") {
        const result = await mailbox(tx, tenant, b);
        return "messages" in result
          ? { ...result, chatTag: chatTag(surface, b, session) }
          : result;
      }
      if (op === "response") return respond(tx, tenant, b);
      check(false, "Unknown route.", 404);
    });
  }
  const platform = surface === "platform";
  if (op === "plans") return prices();
  if (!platform && op === "email-mode")
    return { personal: memberEmailEnabled() };
  if (!platform && op === "register") return register(b);
  if (op === "challenge" || op === "login") {
    const site = platform ? "platform" : slug.parse(b.slug);
    check(platform || site !== "platform");
    const address = email.parse(b.email);
    if (op === "challenge") return challenge(site, address);
    set(await login(site, address, str(20).parse(b.code)));
    return { authenticated: true };
  }
  if (platform && op === "confirm-transfer") {
    const operator = await authorized(session, true, async (_tx, m) => m.id);
    return confirmTransfer(operator, b);
  }
  if (op === "chat")
    return authorized(session, false, (tx, m) => handle(tx, m, b, true), false);
  return authorized(session, platform, async (tx, m, site) => {
    const { tenant, role } = m;
    if (op === "logout") {
      await tx.session.deleteMany({
        where: { tenant, hash: mac(session.split(".")[1]) },
      });
      set("");
      return { signedOut: true };
    }
    if (platform) {
      if (op === "price") {
        const { id, usd, cap } = z
          .object({
            id: str(40),
            usd: z.number().int().min(0).max(100000),
            cap: z.number().int().min(1).max(2147483647),
          })
          .parse(b);
        await tx.price.upsert({
          where: { id },
          create: { id, cap, usd },
          update: { cap, usd },
        });
        await audit(tx, tenant, m.id, "Changed plan " + id);
        return { saved: true };
      }
      if (op === "resolve") {
        const id = str().parse(b.id);
        await tx.inquiry.update({
          where: { id },
          data: { state: "Resolved" },
        });
        await audit(tx, tenant, m.id, "Resolved inquiry " + id);
        return { saved: true };
      }
      check(op === "me");
      const requests = await tx.inquiry.findMany({
        orderBy: { created: "desc" },
      });
      return {
        role,
        name: m.name,
        services: [
          [
            "Hosting",
            process.env.PRIVATE_TEST_SOCKETS === "true"
              ? "Virtualmin private sockets"
              : "Local HTTP only",
          ],
          ["PostgreSQL", "Test database responded"],
          [
            "Default staff sign-in",
            process.env.PRIVATE_TEST_SOCKETS === "true"
              ? testInbox()
                ? "Email OTP · Company and platform"
                : "Email unavailable · Sign-in disabled"
              : localMail
                ? "Local file and Mailpit capture"
                : "Local file only",
          ],
          ["Verified test inbox", testInbox() ? "Configured" : "Off"],
          [
            "Company sign-in email",
            memberEmailEnabled() ? "Member inboxes" : "Test mode",
          ],
          ["Staff OIDC and MFA", "Inactive"],
          [
            "Default notifications",
            invitationsEnabled()
              ? "Gmail team invitations and private workspace alerts"
              : localMail
                ? "In-app and Mailpit capture"
                : "In-app and private file capture",
          ],
          [
            "Background jobs",
            process.env.COMPOSE_LOCAL === "true" &&
            process.env.QUEUE_HOST === "redis"
              ? "Redis and BullMQ"
              : "Database outbox and in-process timer",
          ],
          [
            "Evidence scanning",
            enabled
              ? "Scanner connected"
              : uploadsEnabled
                ? "Offline · files locked until scanned"
                : "Off",
          ],
          [
            "Evidence storage",
            uploadsEnabled
              ? process.env.S3_BUCKET
                ? "S3 configured"
                : "Local encrypted files"
              : "Off",
          ],
          ["Encryption keys", "AES-256-GCM · private test keys"],
          ...(subscriptionsEnabled
            ? [["Online payments", checkoutClient ? "Stripe sandbox" : "Off"]]
            : []),
          ["External monitoring and managed backups", "Outside test scope"],
        ],
        ...(subscriptionsEnabled ? { plans: await tx.price.findMany() } : {}),
        requests: requests.map((r) => ({
          ...r,
          ...JSON.parse(read("inquiry", r.detail)),
        })),
      };
    }
    // Keep the CEO response independent of the case inbox and owner payloads.
    if (role === "CEO") {
      check(op === "me");
      const company = await tx.workspace.findUniqueOrThrow({
        where: { tenant },
        select: { name: true },
      });
      return {
        role,
        name: m.name,
        company: company.name,
        site,
        summary: await reportSummary(tx, tenant),
      };
    }
    const w = await tx.workspace.findUniqueOrThrow({ where: { tenant } });
    if (op === "me") {
      const me = {
        role,
        id: m.id,
        name: m.name,
        company: w.name,
        site,
        version: w.version,
        enabled: uploadsEnabled,
        scannerReady: enabled,
      };
      if (role === "Owner") {
        const invitations = await tx.notice.findMany({
          where: { tenant, kind: invitationKind, ref: null },
          select: { userId: true, sent: true, tries: true, created: true },
        });
        return {
          invitationsEnabled: invitationsEnabled(),
          invitationStatus: Object.fromEntries(
            invitations.map((n) => [
              n.userId,
              n.sent
                ? "Accepted by mail server"
                : n.tries >= 5
                  ? "Delivery failed"
                  : n.tries
                    ? "Retrying"
                    : "Queued",
            ]),
          ),
          ...me,
          form: formKey(b.form),
          forms: [
            { slug: "", name: "Main form", version: w.version },
            ...(await tx.reportingForm.findMany({
              where: { tenant },
              orderBy: [{ created: "asc" }, { slug: "asc" }],
              select: { slug: true, name: true, version: true },
            })),
          ],
          workspace: await formState(tx, w, formKey(b.form)),
          members: await tx.member.findMany({
            where: { tenant },
            select: {
              id: true,
              name: true,
              email: true,
              role: true,
              verified: true,
              active: true,
              expiry: true,
              identity: true,
              reserve: true,
              aliases: true,
            },
          }),
        };
      }
      if (handler(m)) {
        const cases = await visible(tx, m),
          tests = await visible(tx, m, true);
        const notices = await tx.notice.findMany({
          where: {
            tenant,
            userId: m.id,
            ref: { in: cases.map((c) => c.ref) },
          },
          select: { kind: true, ref: true, created: true },
          orderBy: { created: "desc" },
          take: 40,
        });
        return {
          ...me,
          cases,
          tests,
          notices,
          ...(m.role === "External" ? { accessEnds: m.expiry } : {}),
          myTasks: await tx.entry.findMany({
            where: {
              tenant,
              userId: m.id,
              done: false,
              due: { not: null },
              ref: { in: [...cases, ...tests].map((c) => c.ref) },
            },
            select: { ref: true, kind: true, due: true },
            orderBy: { due: "asc" },
          }),
          ...(m.reserve ? { recovery: await recovery(tx, m) } : {}),
        };
      }
      return me;
    }
    if (op === "recovery") return recovery(tx, m, str(64).parse(b.ticket));
    if (op === "case") {
      const result = await handle(tx, m, b);
      return b.action === "detail"
        ? { ...result, chatTag: chatTag(surface, b, session) }
        : result;
    }
    if (op === "register-export") {
      check(["Intake", "Independent"].includes(role));
      const rows = await visible(tx, m);
      await audit(tx, tenant, m.id, "Export case register");
      return rows;
    }
    if (op === "readiness")
      return readiness(tx, m, b.export === true, formKey(b.form));
    if (op === "manage") return manage(tx, m, b.action, b);
    if (op === "test") {
      check(role === "Owner");
      return submit(tx, tenant, b, true);
    }
    if (op === "qr") {
      const form = formKey(b.form);
      check(role === "Owner" || (role === "Survey" && !form));
      check((await formState(tx, w, form)).published);
      check(!form || !b.id);
      let url = origins.portal + "/" + site + (form ? "/form/" + form : "");
      if (b.id) {
        const c = await tx.campaign.findUniqueOrThrow({
          where: { tenant_id: { tenant, id: str().parse(b.id) } },
        });
        url += "/feedback/" + c.id;
      }
      return {
        url,
        image: await QR.toDataURL(url, { width: 420, margin: 4 }),
      };
    }
    if (op === "campaigns") {
      check(w.published, "Publish the reporting website first.", 409);
      return campaigns(tx, m, b);
    }
    if (op === "ethics") return ethics(tx, m, b);
    if (op === "billing") return billing(tx, m, b);
    check(false, "Unknown route.", 404);
  });
}
