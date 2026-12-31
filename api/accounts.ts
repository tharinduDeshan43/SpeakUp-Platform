import { writeFile, mkdir } from "node:fs/promises";
import { z } from "zod";
import {
  db,
  defaults,
  mac,
  token,
  audit,
  check,
  Problem,
  email,
  str,
  slug,
  limit,
  Tx,
  live,
  scope,
  serialize,
  same,
  roles,
  settings,
} from "./base";
import { subscriptionsEnabled } from "../shared/features";
import { formState, formKey, updateForm } from "./forms";
import { publicationChecks } from "../shared/publication";
import type { Member } from "@prisma/client";
import { randomInt } from "node:crypto";
import { localMail, gmailChannel } from "./delivery";
import {
  isDemoMailbox,
  testInbox,
  testMailer,
  memberMailer,
  otpSender,
} from "./resend-test";

const hosted = () => process.env.PRIVATE_TEST_SOCKETS === "true";
const alias = (address: string) => address.endsWith(".invalid");

export function memberEmailEnabled() {
  if (!hosted()) return false;
  const sender = otpSender();
  return !!sender && ("provider" in sender || !!testInbox());
}

function checkNewMember(address: string, owner?: string) {
  if (!hosted()) return;
  if (alias(address)) {
    check(
      !memberEmailEnabled() && (!owner || alias(owner)),
      "Enter an email address that can receive a sign-in code.",
      400,
    );
    return;
  }
  check(
    memberEmailEnabled(),
    "Email setup is pending. Ask the site administrator to verify the sender before using personal addresses.",
    503,
  );
}

export async function register(input: unknown) {
  const data = z
    .object({
      name: str(),
      slug,
      country: str(80),
      industry: str(),
      size: z.number().int().positive().max(100000000),
      email,
      admin: str(),
      plan: subscriptionsEnabled
        ? str()
        : z
            .unknown()
            .transform(() => "Free")
            .default("Free"),
      language: str(50),
      currency: z.enum(["USD", "AED", "LKR", "EUR", "SGD", "GBP"]),
      trading: z.string().max(200),
      registration: z.string().max(100),
      address: str(500),
      phone: str(40),
      website: z.union([
        z.literal(""),
        z
          .string()
          .url()
          .max(300)
          .regex(/^https?:\/\//),
      ]),
    })
    .parse(input);
  checkNewMember(data.email);
  check(data.slug !== "platform", "Choose another site address.", 409);
  if (subscriptionsEnabled) {
    const plan = await db.price.findUnique({ where: { id: data.plan } });
    check(
      plan && plan.cap >= data.size,
      "Choose a plan for your headcount.",
      400,
    );
  }
  await db.$transaction(async (tx) => {
    const { id: tenant } = await tx.directory.create({
      data: { slug: data.slug },
    });
    await tx.$queryRaw`SELECT set_config('app.tenant',${tenant},true)`;
    await tx.workspace.create({
      data: {
        tenant,
        name: data.name,
        size: data.size,
        country: data.country,
        profile: data,
        plan: data.plan,
        draft: { ...defaults },
        billing: subscriptionsEnabled ? "Trial" : "Free",
        trialEnds: subscriptionsEnabled
          ? new Date(Date.now() + 14 * 86400000)
          : null,
      },
    });
    const user = await tx.member.create({
      data: { tenant, email: data.email, name: data.admin, role: "Owner" },
    });
    await audit(tx, tenant, user.id, "Company registered");
  });
  return { slug: data.slug };
}
function signInChannel(site: string, address: string, demo: boolean) {
  const remote = hosted();
  if (!remote && !(demo && isDemoMailbox(site, address))) return;
  if (remote && !alias(address)) {
    // Operator access remains limited to the existing platform account.
    check(site !== "platform", "Use your platform operator account.", 400);
    const sender = otpSender();
    check(sender, "Email setup is pending. Use your existing test login.", 400);
    if ("provider" in sender) return gmailChannel(sender);
    const keySource = testInbox();
    check(
      keySource,
      "Email is unavailable. Contact the site administrator.",
      503,
    );
    return memberMailer(keySource, sender);
  }
  const inbox = testInbox();
  if (!remote && !inbox) return;
  check(inbox, "Email is unavailable. Contact the site administrator.", 503);
  return {
    delivery: "resend-test" as const,
    binding: "resend:" + inbox.enabledAt + ":",
    signIn: (_address: string, code: string) =>
      testMailer(inbox).signIn(code, site === "platform"),
  };
}
export async function challenge(site: string, address: string) {
  const key = site + ":" + address;
  await limit("challenge:" + key, 8);
  const directory = await db.directory.findUnique({ where: { slug: site } });
  const channel = signInChannel(site, address, !!directory?.demo);
  // Include unknown members in the same cross-workspace rate limit.
  if (channel?.delivery === "email") await limit("member-otp:" + address, 5);
  const binding = channel ? key + ":" + channel.binding : key;
  if (directory) {
    const issued = await scope(directory.id, async (tx) => {
      const tenant = directory.id;
      await serialize(tx, tenant);
      const m = await tx.member.findUnique({
        where: { tenant_email: { tenant, email: address } },
      });
      if (!m?.active || (m.expiry && m.expiry <= new Date())) return;
      const code = randomInt(10000000, 100000000).toString();
      await tx.member.update({
        where: { tenant_id: { tenant, id: m.id } },
        data: {
          challenge: mac(binding + code),
          validUntil: new Date(Date.now() + 600000),
        },
      });
      if (channel) return { code, address: m.email };
      await mkdir(".local/mail", { recursive: true });
      await writeFile(
        ".local/mail/" + mac(key) + ".txt",
        address + "\n" + code,
        { mode: 0o600 },
      );
      return { code, address: m.email };
    });
    if (channel && issued) {
      try {
        await channel.signIn(issued.address, issued.code);
      } catch {
        // Do not invalidate a newer code issued by a concurrent request.
        await scope(directory.id, async (tx) => {
          await tx.member.updateMany({
            where: {
              tenant: directory.id,
              email: address,
              challenge: mac(binding + issued.code),
            },
            data: { challenge: null, validUntil: null },
          });
        });
        check(
          false,
          "Email delivery unavailable. Please request a new code later.",
          503,
        );
      }
    } else if (localMail && issued)
      await localMail
        .signIn(address, site, issued.code)
        .catch(() => console.error("Local mail capture unavailable"));
  }
  return {
    requested: true,
    delivery: channel?.delivery ?? (localMail ? "mailpit" : "file"),
  };
}
export async function login(site: string, address: string, code: string) {
  const key = site + ":" + address;
  await limit("verify:" + key, 10);
  const dir = await db.directory.findUnique({ where: { slug: site } });
  const denied = "Sign-in failed. Check your details or request a new code.";
  check(dir, denied, 401);
  const channel = signInChannel(site, address, dir.demo);
  const binding = channel ? key + ":" + channel.binding : key;
  return scope(dir.id, async (tx) => {
    const tenant = dir.id;
    await serialize(tx, tenant);
    const m = await tx.member.findUnique({
      where: { tenant_email: { tenant, email: address } },
    });
    check(
      m?.active &&
        m.validUntil &&
        m.validUntil > new Date() &&
        (!m.expiry || m.expiry > new Date()) &&
        same(mac(binding + code), m.challenge || ""),
      denied,
      401,
    );
    await tx.member.update({
      where: { tenant_id: { tenant, id: m.id } },
      data: {
        challenge: null,
        validUntil: null,
        verified: true,
        ...(m.reserve && !m.verified ? { reserveSince: new Date() } : {}),
      },
    });
    const secret = token();
    await tx.session.create({
      data: {
        tenant,
        hash: mac(secret),
        userId: m.id,
        expires: new Date(Date.now() + 1800000),
        ends: new Date(Date.now() + 28800000),
      },
    });
    await audit(tx, tenant, m.id, "Signed in");
    return tenant + "." + secret;
  });
}
export async function authorized<T>(
  cookie: string,
  platform: boolean,
  fn: (tx: Tx, m: Member, site: string) => Promise<T>,
  renew = true,
) {
  const [tenant, secret] = cookie.split(".");
  check(tenant && secret, "Sign in to continue.", 401);
  return scope(tenant, async (tx) => {
    await serialize(tx, tenant);
    const now = new Date(),
      hash = mac(secret);
    const session = await tx.session.findUnique({
      where: { tenant_hash: { tenant, hash } },
    });
    check(
      session && session.expires > now && session.ends > now,
      "Session expired. Please sign in again.",
      401,
    );
    const m = await tx.member.findUnique({
      where: { tenant_id: { tenant, id: session.userId } },
    });
    const dir = await tx.directory.findUnique({ where: { id: tenant } });
    check(
      m &&
        live(m) &&
        dir &&
        platform === (m.role === "Platform") &&
        platform === (dir.slug === "platform"),
      "Sign in to continue.",
      401,
    );
    if (renew)
      await tx.session.update({
        where: { tenant_hash: { tenant, hash } },
        data: { expires: new Date(Date.now() + 1800000) },
      });
    return fn(tx, m, dir.slug);
  });
}
export const invitationKind = "Team invitation";
export function invitationsEnabled() {
  if (!hosted() || !process.env.TEST_PREVIEW_HOST) return false;
  const sender = otpSender();
  return !!sender && "provider" in sender;
}
async function queueInvitation(tx: Tx, member: Member) {
  const { tenant, id: userId, email: address } = member;
  check(
    invitationsEnabled() && !alias(address),
    "Email invitations are unavailable.",
    409,
  );
  check(
    member.active &&
      !member.verified &&
      (!member.expiry || member.expiry > new Date()),
    "Only pending members can be invited.",
    409,
  );
  await limit("team-invite:" + tenant, 20);
  await limit("invite-address:" + address, 3);
  const key = "invite:" + userId;
  const old = await tx.notice.findUnique({
    where: { tenant_key: { tenant, key } },
  });
  check(
    !old ||
      ((old.sent || old.tries >= 5) && +old.created <= Date.now() - 60000),
    "An invitation is already queued or was just sent.",
    409,
  );
  const now = new Date();
  await tx.notice.upsert({
    where: { tenant_key: { tenant, key } },
    create: { tenant, userId, key, kind: invitationKind, emailRequested: true },
    update: {
      created: now,
      sent: null,
      retry: now,
      tries: 0,
      emailRequested: true,
    },
  });
}
export async function manage(tx: Tx, m: Member, action: string, b: any) {
  const { tenant } = m;
  check(m.role === "Owner");
  const workspace = await tx.workspace.findUniqueOrThrow({ where: { tenant } });
  const form = formKey(b.form);
  const w = await formState(tx, workspace, form);
  if (action === "create-form") {
    const name = str(100).parse(b.name);
    const key = slug.parse(b.slug);
    const draft = b.copy === true ? w.draft : defaults;
    check(draft && typeof draft === "object", "Choose a valid draft.", 400);
    await tx.reportingForm.create({ data: { tenant, slug: key, name, draft } });
    await audit(tx, tenant, m.id, "Created reporting form " + key);
    return { form: key };
  }
  if (action === "resend-invite") {
    const member = await tx.member.findUniqueOrThrow({
      where: { tenant_id: { tenant, id: str().parse(b.id) } },
    });
    await queueInvitation(tx, member);
    await audit(tx, tenant, m.id, "Queued team invitation " + member.id);
    return { queued: true };
  }
  if (action === "invite") {
    const data = z
      .object({
        email,
        name: str(),
        role: z.enum(roles),
        aliases: z
          .string()
          .trim()
          .max(300)
          .refine(
            (v) =>
              !v ||
              (v.split(",").length <= 5 &&
                v
                  .split(",")
                  .every(
                    (a) => a.trim().length >= 3 && /[\p{L}\p{N}]/u.test(a),
                  )),
            "Use up to five names with at least three characters each.",
          )
          .default(""),
        identity: z.boolean().default(false),
        reserve: z.boolean().default(false),
        expiry: z.string().optional(),
      })
      .parse(b);
    check(
      subscriptionsEnabled || !["Finance", "Partner"].includes(data.role),
      "This role requires subscriptions.",
      400,
    );
    check(
      !data.reserve || (data.role === "Independent" && !data.identity),
      "A reserve must be independent and cannot have identity access.",
      400,
    );
    check(
      !data.identity ||
        ["Intake", "Independent", "Investigator"].includes(data.role),
    );
    const expiry =
      data.role === "External" ? new Date(data.expiry || "") : null;
    check(
      !expiry || expiry > new Date(),
      "External access needs a future expiry.",
      400,
    );
    // Owner only. The tenant lock also serializes two simultaneous invitations.
    const existing = await tx.member.findUnique({
      where: { tenant_email: { tenant, email: data.email } },
      select: { id: true },
    });
    if (existing)
      throw new Problem(
        "This email already belongs to a member of this company. Check the team list or use a different work email.",
        409,
        "email",
      );
    checkNewMember(data.email, m.email);
    const candidate = await tx.member.create({
      data: { ...data, tenant, expiry },
    });
    if (b.emailInvite === true) await queueInvitation(tx, candidate);
    await audit(
      tx,
      tenant,
      m.id,
      "Invited " + candidate.role + " " + candidate.id,
    );
    return { invited: true };
  }
  if (action === "revoke") {
    const id = str().parse(b.id);
    check(id !== m.id);
    const target = await tx.member.findUniqueOrThrow({
      where: { tenant_id: { tenant, id } },
    });
    check(target.role !== "Owner");
    await tx.member.update({
      where: { tenant_id: { tenant, id } },
      data: { active: false, challenge: null },
    });
    await tx.session.deleteMany({ where: { tenant, userId: id } });
    // Route active assignments to verified independent recipients, never to an administrator.
    const { exclude } = await import("./cases");
    for (const a of await tx.access.findMany({
      where: { tenant, userId: id, excluded: false },
    }))
      await exclude(tx, tenant, a.ref, target, m.id);
    await audit(tx, tenant, m.id, "Revoked " + id);
    return { revoked: true };
  }
  if (action === "save") {
    const draftSchema = settings.extend({
      privacy: z.string().max(5000),
      policy: z.string().max(5000),
      external: z.string().max(1500),
    });
    const draft = draftSchema.parse(b.draft);
    check(
      draft.fields.every(
        (f) => !f.category || draft.categories.includes(f.category),
      ),
      "Check question categories in step 8.",
      400,
    );
    check(
      new Set(draft.fields.map((f) => f.label.toLowerCase())).size ===
        draft.fields.length,
      "Give each question a different label.",
      400,
    );
    check(
      draft.independent.every((x) => draft.categories.includes(x)),
      "Escalation categories must exist.",
      400,
    );
    const step = z.number().int().min(1).max(13).parse(b.step);
    await updateForm(tx, tenant, form, {
      step,
      draft,
      tested:
        JSON.stringify(draftSchema.parse(w.draft)) === JSON.stringify(draft) &&
        w.tested,
    });
    await audit(
      tx,
      tenant,
      m.id,
      "Saved portal draft" + (form ? " " + form : ""),
    );
    return { saved: true };
  }
  if (action === "publish") {
    const members = await tx.member.findMany({
      where: { tenant },
      select: {
        role: true,
        active: true,
        verified: true,
        expiry: true,
        reserve: true,
      },
    });
    const status = publicationChecks(members, w.draft, w.tested);
    check(
      status.routesReady,
      "Check Team before publishing. Intake officer: " +
        status.intake +
        ", independent recipient: " +
        status.independent +
        ". Each must sign in separately.",
      409,
    );
    check(
      !status.missingNotices.length,
      "Complete step 9. Missing " + status.missingNotices.join(", ") + ".",
      409,
    );
    const config = settings.parse(w.draft);
    check(w.tested, "Submit a test report using this draft first.", 409);
    const version = w.version + 1;
    await tx.revision.create({ data: { tenant, form, version, config } });
    await updateForm(tx, tenant, form, {
      published: config,
      version,
      step: 13,
    });
    await audit(
      tx,
      tenant,
      m.id,
      "Published revision " + version + (form ? " " + form : ""),
    );
    return { version };
  }
  check(false, "Unknown setting.", 404);
}
