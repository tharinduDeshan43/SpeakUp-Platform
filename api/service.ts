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
import { readiness } from "./compliance";
import { billing, confirmTransfer } from "./billing";
import { register, challenge, login, authorized, manage } from "./accounts";
import { handle, visible, mailbox, submit, recovery } from "./cases";
import { campaigns, respond, ethics } from "./programs";
import { enabled } from "./evidence";
import { localMail } from "./delivery";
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
  if (op === "health") {
    await db.$queryRaw`SELECT 1`;
    return { healthy: true };
  }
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
    if (op === "sample") {
      // Only rows created in the isolated fixture table are visible to marketing.
      return db.$queryRaw`SELECT day,category,stage FROM "Illustration" ORDER BY day`;
    }
    check(false, "Unknown route.", 404);
  }
  if (surface === "portal") {
    const site = slug.parse(b.slug);
    const dir = await db.directory.findUnique({ where: { slug: site } });
    check(dir, "Reporting website unavailable.", 404);
    const tenant = dir.id;
    if (op === "mail")
      await limit("mail:" + tenant + String(b.ref).toUpperCase().trim(), 45);
    return scope(tenant, async (tx) => {
      await serialize(tx, tenant);
      const w = await tx.workspace.findUnique({ where: { tenant } });
      check(w?.published, "Reporting website unavailable.", 404);
      if (op === "site")
        return {
          name: w.name,
          version: w.version,
          config: settings.parse(w.published),
          enabled,
        };
      if (op === "report") return submit(tx, tenant, b);
      if (op === "mail") return mailbox(tx, tenant, b);
      if (op === "response") return respond(tx, tenant, b);
      check(false, "Unknown route.", 404);
    });
  }
  const platform = surface === "platform";
  if (op === "plans") return prices();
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
        await tx.inquiry.update({ where: { id }, data: { state: "Resolved" } });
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
            "Staff sign-in",
            localMail ? "Local file and Mailpit capture" : "Local file only",
          ],
          ["Staff OIDC and MFA", "Inactive"],
          [
            "Notifications",
            localMail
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
            enabled ? "Scanner configured" : "Off · text reporting available",
          ],
          [
            "Evidence storage",
            enabled
              ? process.env.S3_BUCKET
                ? "S3 configured"
                : "Local encrypted files"
              : "Off",
          ],
          ["Encryption keys", "AES-256-GCM · private test keys"],
          [
            "Online payments",
            checkoutClient
              ? "Stripe sandbox checkout configured"
              : process.env.STRIPE_TEST_WEBHOOK_SECRET
                ? "Stripe test receiver configured"
                : "Off · local invoice exercises only",
          ],
          ["External monitoring and managed backups", "Outside test scope"],
        ],
        plans: await tx.price.findMany(),
        requests: requests.map((r) => ({
          ...r,
          ...JSON.parse(read("inquiry", r.detail)),
        })),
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
        enabled,
      };
      if (role === "Owner")
        return {
          ...me,
          workspace: w,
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
            },
          }),
        };
      if (handler(m)) {
        const cases = await visible(tx, m),
          tests = await visible(tx, m, true);
        const notices = await tx.notice.findMany({
          where: { tenant, userId: m.id, ref: { in: cases.map((c) => c.ref) } },
          select: { kind: true, ref: true, created: true },
          orderBy: { created: "desc" },
          take: 40,
        });
        return {
          ...me,
          cases,
          tests,
          notices,
          ...(m.reserve ? { recovery: await recovery(tx, m) } : {}),
        };
      }
      return me;
    }
    if (op === "recovery") return recovery(tx, m, str(64).parse(b.ticket));
    if (op === "case") return handle(tx, m, b);
    if (op === "register-export") {
      check(["Intake", "Independent"].includes(role));
      const rows = await visible(tx, m);
      await audit(tx, tenant, m.id, "Export case register");
      return rows;
    }
    if (op === "readiness") return readiness(tx, m, b.export === true);
    if (op === "manage") return manage(tx, m, b.action, b);
    if (op === "test") {
      check(role === "Owner");
      return submit(tx, tenant, b, true);
    }
    if (op === "qr") {
      check(["Owner", "Survey"].includes(role) && w.published);
      let url = origins.portal + "/" + site;
      if (b.id) {
        const c = await tx.campaign.findUniqueOrThrow({
          where: { tenant_id: { tenant, id: str().parse(b.id) } },
        });
        url += "/feedback/" + c.id;
      }
      return { url, image: await QR.toDataURL(url, { width: 420, margin: 4 }) };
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
