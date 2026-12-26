import { writeFile, mkdir } from "node:fs/promises";
import { z } from "zod";
import {
  db,
  defaults,
  mac,
  token,
  audit,
  check,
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
import { publicationChecks } from "../shared/publication";
import type { Member } from "@prisma/client";
import { randomInt } from "node:crypto";
import { localMail } from "./delivery";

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
      plan: str(),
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
  check(data.slug !== "platform", "Choose another site address.", 409);
  const plan = await db.price.findUnique({ where: { id: data.plan } });
  check(
    plan && plan.cap >= data.size,
    "Choose a plan for your headcount.",
    400,
  );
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
        trialEnds: new Date(Date.now() + 14 * 86400000),
      },
    });
    const user = await tx.member.create({
      data: { tenant, email: data.email, name: data.admin, role: "Owner" },
    });
    await audit(tx, tenant, user.id, "Company registered");
  });
  return { slug: data.slug };
}
export async function challenge(site: string, address: string) {
  const key = site + ":" + address;
  await limit("challenge:" + key, 8);
  const directory = await db.directory.findUnique({ where: { slug: site } });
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
          challenge: mac(key + code),
          validUntil: new Date(Date.now() + 600000),
        },
      });
      await mkdir(".local/mail", { recursive: true });
      await writeFile(
        ".local/mail/" + mac(key) + ".txt",
        address + "\n" + code,
        { mode: 0o600 },
      );
      return code;
    });
    if (localMail && issued)
      await localMail
        .signIn(address, site, issued)
        .catch(() => console.error("Local mail capture unavailable"));
  }
  return { requested: true, delivery: localMail ? "mailpit" : "file" };
}
export async function login(site: string, address: string, code: string) {
  const key = site + ":" + address;
  await limit("verify:" + key, 10);
  const dir = await db.directory.findUnique({ where: { slug: site } });
  const denied = "Sign-in failed. Check your details or request a new code.";
  check(dir, denied, 401);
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
        same(mac(key + code), m.challenge || ""),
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
    await tx.session.update({
      where: { tenant_hash: { tenant, hash } },
      data: { expires: new Date(Date.now() + 1800000) },
    });
    return fn(tx, m, dir.slug);
  });
}
export async function manage(tx: Tx, m: Member, action: string, b: any) {
  const { tenant } = m;
  check(m.role === "Owner");
  const w = await tx.workspace.findUniqueOrThrow({ where: { tenant } });
  if (action === "invite") {
    const data = z
      .object({
        email,
        name: str(),
        role: z.enum(roles),
        identity: z.boolean().default(false),
        reserve: z.boolean().default(false),
        expiry: z.string().optional(),
      })
      .parse(b);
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
    const candidate = await tx.member.create({
      data: { ...data, tenant, expiry },
    });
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
    await tx.workspace.update({
      where: { tenant },
      data: {
        step,
        draft,
        tested:
          JSON.stringify(draftSchema.parse(w.draft)) ===
            JSON.stringify(draft) && w.tested,
      },
    });
    await audit(tx, tenant, m.id, "Saved portal draft");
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
    await tx.revision.create({ data: { tenant, version, config } });
    await tx.workspace.update({
      where: { tenant },
      data: { published: config, version, step: 13 },
    });
    await audit(tx, tenant, m.id, "Published revision " + version);
    return { version };
  }
  check(false, "Unknown setting.", 404);
}
