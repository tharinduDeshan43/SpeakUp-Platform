import { PrismaClient, Prisma, Member } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { DateTime } from "luxon";
import { z } from "zod";
import { inputKinds } from "../shared/form";
export const env = process.env;
export const origins = {
  staff: env.STAFF_ORIGIN!,
  portal: env.PORTAL_ORIGIN!,
  market: env.MARKET_ORIGIN!,
  platform: env.PLATFORM_ORIGIN!,
};
export type Surface = keyof typeof origins;
export const allowedLocal =
  env.DEVELOPMENT_ONLY === "true" &&
  Object.values(origins).every((o) =>
    /^http:\/\/(localhost|127\.0\.0\.[1-4]|[a-z]+\.localhost):\d+$/.test(o),
  );
if (
  !allowedLocal ||
  env.LOCAL_MASTER_KEY === env.AUDIT_KEY ||
  new Set(Object.values(origins)).size !== 4 ||
  ![env.LOCAL_MASTER_KEY, env.AUDIT_KEY].every(
    (s) => s && /^[a-f0-9]{64}$/.test(s),
  )
)
  throw Error(
    "Only isolated local deployments with generated keys are enabled.",
  );
if (new URL(env.DATABASE_URL!).username !== "speak_runtime")
  throw Error("The application requires its restricted runtime login.");
export const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: env.DATABASE_URL, max: 16 }),
});
export type Tx = Prisma.TransactionClient;
export class Problem extends Error {
  constructor(
    message: string,
    public status = 400,
    public field?: "email",
  ) {
    super(message);
  }
}
export function check(
  value: unknown,
  message = "Access denied.",
  status = 403,
): asserts value {
  if (!value) throw new Problem(message, status);
}
export const token = () => randomBytes(24).toString("base64url");
export const mac = (s: string) =>
  createHmac("sha256", env.AUDIT_KEY!).update(s).digest("hex");
export const same = (a: string, b: string) =>
  a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const key = (context: string) =>
  createHmac("sha256", Buffer.from(env.LOCAL_MASTER_KEY!, "hex"))
    .update(context)
    .digest();
export function seal(ctx: string, text: string) {
  const iv = randomBytes(12),
    c = createCipheriv("aes-256-gcm", key(ctx), iv);
  const body = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64");
}
export function read(ctx: string, encrypted: string) {
  const data = Buffer.from(encrypted, "base64"),
    c = createDecipheriv("aes-256-gcm", key(ctx), data.subarray(0, 12));
  c.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([c.update(data.subarray(28)), c.final()]).toString(
    "utf8",
  );
}
export async function scope<T>(tenant: string, work: (tx: Tx) => Promise<T>) {
  return db.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT set_config('app.tenant',${tenant},true)`;
      return work(tx);
    },
    { maxWait: 10000, timeout: 20000 },
  );
}
// Serialize sensitive mutations before checking live membership, conflicts or prior state.
export async function serialize(tx: Tx, tenant: string) {
  await tx.$queryRaw`SELECT 1 AS held FROM pg_advisory_xact_lock(hashtextextended(${tenant},0))`;
}
export async function audit(
  tx: Tx,
  tenant: string,
  actor: string,
  action: string,
  ref?: string,
) {
  await serialize(tx, tenant);
  const last = await tx.event.findFirst({
    where: { tenant },
    orderBy: { seq: "desc" },
  });
  const created = new Date();
  const hash = mac(
    JSON.stringify([
      tenant,
      last?.hash || "",
      actor,
      action,
      ref ?? null,
      created,
    ]),
  );
  await tx.event.create({
    data: { tenant, actor, action, ref, created, hash },
  });
}
export async function limit(id: string, cap = 20) {
  const key = mac(id),
    now = new Date(),
    until = new Date(Date.now() + 600_000);
  const rows = await db.$queryRaw<
    { hits: number }[]
  >`INSERT INTO "Limit"(id,until) VALUES(${key},${until}) ON CONFLICT(id) DO UPDATE SET hits=CASE WHEN "Limit".until<${now} THEN 1 ELSE "Limit".hits+1 END,until=CASE WHEN "Limit".until<${now} THEN ${until} ELSE "Limit".until END RETURNING hits`;
  check(
    rows[0].hits <= cap,
    "Please wait ten minutes before trying again.",
    429,
  );
}
export const str = (n = 200) => z.string().trim().min(1).max(n);
export const slug = z.string().regex(/^[a-z0-9][a-z0-9-]{1,57}[a-z0-9]$/);
export const email = z.string().trim().toLowerCase().email().max(254);
export { roles } from "../shared/roles";
export const live = (m: Member) =>
  m.active && m.verified && (!m.expiry || m.expiry > new Date());
export const handler = (m: Member) =>
  live(m) &&
  ["Intake", "Independent", "Investigator", "External"].includes(m.role);
export const person = (m: Member) => ({ id: m.id, name: m.name, role: m.role });
export const categories =
  "Financial fraud|Theft|Bribery|Corruption|Workplace harassment|Sexual harassment|Bullying|Discrimination|Abuse of authority|Conflicts of interest|Health and safety|Environmental misconduct|Data privacy violations|Cybersecurity incidents|Employee grievances|Procurement misconduct|Supplier misconduct|Regulatory violations|Policy violations|Retaliation|Other concerns".split(
    "|",
  );
export const settings = z.object({
  color: z.string().regex(/^#[a-fA-F0-9]{6}$/),
  welcome: str(500),
  instructions: str(1500),
  privacy: str(5000),
  policy: str(5000),
  external: str(1500),
  zone: str(80).refine((v) => DateTime.now().setZone(v).isValid),
  days: z.number().int().min(1).max(365),
  months: z.number().int().min(1).max(36),
  units: z.string().max(500),
  categories: z
    .array(str(100))
    .min(1)
    .max(60)
    .refine((a) => new Set(a).size === a.length),
  question: z.string().max(250),
  fields: z
    .array(
      z
        .object({
          kind: z.enum(inputKinds),
          label: str(160),
          required: z.boolean(),
          category: z.string().trim().max(100),
          options: z.array(str(100)).max(25),
        })
        .refine((q) =>
          q.kind === "Dropdown"
            ? q.options.length > 1 &&
              new Set(q.options).size === q.options.length
            : q.options.length === 0,
        ),
    )
    .max(15)
    .default([]),
  independent: z.array(str(100)).max(60),
  languages: z
    .array(
      z.enum([
        "en",
        "ar",
        "si",
        "ta",
        "de",
        "fr",
        "es",
        "nl",
        "it",
        "pt",
        "pl",
      ]),
    )
    .min(1),
  brand: z.boolean(),
  logo: z
    .string()
    .regex(/^(?:data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/=]{1,100000})?$/),
});
export type Settings = z.infer<typeof settings>;
export const defaults: Settings = {
  color: "#6244d5",
  welcome: "Speak up in confidence",
  instructions:
    "Describe what happened, where and when. Leave out identifying details if you wish to stay anonymous.",
  privacy: "",
  policy: "",
  external: "",
  zone: "UTC",
  days: 5,
  months: 2,
  units: "",
  categories,
  question: "",
  fields: [],
  independent: ["Retaliation"],
  languages: ["en"],
  brand: true,
  logo: "",
};
export function deadlines(
  start: Date,
  c: Pick<Settings, "zone" | "days" | "months">,
) {
  const time = DateTime.fromJSDate(start, { zone: c.zone });
  return {
    ackDue: time.plus({ days: c.days }).toJSDate(),
    feedbackDue: time.plus({ months: c.months }).toJSDate(),
  };
}
export async function notify(
  tx: Tx,
  m: Member,
  kind: string,
  ref: string,
  key = token(),
) {
  await tx.notice.upsert({
    where: { tenant_key: { tenant: m.tenant, key } },
    create: {
      tenant: m.tenant,
      userId: m.id,
      kind,
      ref,
      key,
      emailRequested:
        env.PRIVATE_TEST_SOCKETS === "true" &&
        !!env.TEST_PREVIEW_HOST &&
        !m.email.endsWith(".invalid"),
    },
    update: {},
  });
}
