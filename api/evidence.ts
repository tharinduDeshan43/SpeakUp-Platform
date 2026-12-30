import { createHash, randomUUID } from "node:crypto";
import {
  mkdir,
  writeFile,
  readFile,
  statfs,
  lstat,
  unlink,
} from "node:fs/promises";
import { join } from "node:path";
import {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import type { Incident, Member, Evidence } from "@prisma/client";
import { z } from "zod";
import {
  Tx,
  check,
  seal,
  read,
  audit,
  env,
  handler,
  notify,
  scope,
  serialize,
} from "./base";
import { scan, enabled, ScanRejected } from "./scanner";
import { validate } from "./file-types";
import { caseLimit, caseCount, fileLimit } from "../shared/assets";
import { acceptPart } from "./upload-parts";
import { evidenceKey } from "../shared/evidence-key.mjs";
export { validate } from "./file-types";
export { scan, enabled, prepareScanner } from "./scanner";
export let uploadsEnabled = env.EVIDENCE_UPLOADS !== "off";
const s3 = env.S3_BUCKET
  ? new S3Client({ endpoint: env.S3_ENDPOINT, forcePathStyle: true })
  : null;
const sha = (data: Buffer) => createHash("sha256").update(data).digest("hex");

const root = join(".local", "evidence");
const workspaceLimit = 250 * 1024 * 1024;
const context = (f: Pick<Evidence, "tenant" | "ref" | "id">) =>
  f.tenant + f.ref + f.id;

async function store(
  f: Pick<Evidence, "id" | "tenant" | "ref" | "mime" | "storage">,
  base64: string,
) {
  const key = evidenceKey(f);
  const encrypted = seal(context(f), base64);
  if (s3) {
    await s3.send(
      new PutObjectCommand({
        Bucket: env.S3_BUCKET,
        Key: key,
        Body: encrypted,
        IfNoneMatch: "*",
      }),
    );
    return;
  }
  // The private .local directory is shared across releases. Never use public_html.
  await writePrivate(key, encrypted);
}
async function writePrivate(key: string, encrypted: string) {
  const path = join(root, key);
  let dir = root;
  const folders = key.split("/").slice(0, -1);
  for (const part of ["", ...folders]) {
    dir = join(dir, part);
    await mkdir(dir, { recursive: true, mode: 0o700 });
    const st = await lstat(dir);
    check(
      st.isDirectory() &&
        (process.platform === "win32" || (st.mode & 0o077) === 0),
      "Private storage unavailable.",
      503,
    );
  }
  const disk = await statfs(root);
  check(
    disk.bavail * disk.bsize > 512 * 1024 * 1024 + encrypted.length,
    "Storage full. Continue with text.",
    507,
  );
  await writeFile(path, encrypted, { flag: "wx", mode: 0o600 });
}

// Exercise the actual private release volume with a disposable encrypted
// control. No case, user, notification or external service is involved.
export async function prepareStorage() {
  if (s3 || !uploadsEnabled) return;
  const key = "v2/.check-" + randomUUID();
  const path = join(root, key);
  try {
    const value = randomUUID();
    await writePrivate(key, seal(key, value));
    try {
      check(read(key, await readFile(path, "utf8")) === value);
    } finally {
      await unlink(path);
    }
  } catch {
    uploadsEnabled = false;
    console.error(
      "Private storage check failed. Text reporting remains available.",
    );
  }
}
async function original(f: Evidence) {
  const key = evidenceKey(f);
  let encrypted: string;
  if (f.storage === "s3" || f.storage === "s3-v2") {
    check(s3, "Storage unavailable.", 503);
    const object = await s3.send(
      new GetObjectCommand({ Bucket: env.S3_BUCKET, Key: key }),
    );
    check(
      object.Body && (object.ContentLength ?? Infinity) < 10000000,
      "File unavailable.",
      409,
    );
    encrypted = await object.Body.transformToString();
  } else {
    const path = join(root, key);
    const info = await lstat(path);
    check(info.isFile() && info.size < 10000000, "File unavailable.", 409);
    encrypted = await readFile(path, "utf8");
  }
  const bytes = Buffer.from(read(context(f), encrypted), "base64");
  check(
    bytes.length === f.size && sha(bytes) === f.checksum,
    "Integrity check failed.",
    409,
  );
  return bytes;
}
export async function evidence(tx: Tx, c: Incident, b: any, m?: Member) {
  const { tenant, ref } = c;
  if (b.action === "download") {
    check(m);
    const f = await tx.evidence.findUniqueOrThrow({
      where: { tenant_ref_id: { tenant, ref, id: z.uuid().parse(b.id) } },
    });
    check(
      f.scanState === "clean",
      "This file has not passed its security check.",
      423,
    );
    const bytes = await original(f);
    await audit(tx, tenant, m.id, "Evidence downloaded " + f.id, ref);
    return { base64: bytes.toString("base64"), mime: f.mime };
  }
  check(uploadsEnabled, "Uploads unavailable. Continue with text.", 503);
  check(!c.test, "Upload evidence on a submitted report.", 409);
  let payload = b.base64;
  if (b.part !== undefined) {
    const result = acceptPart(tenant, ref, b, m?.id);
    if (typeof result !== "string") return result;
    payload = result;
  }
  const base64 = z
    .string()
    .max(Math.ceil(fileLimit / 3) * 4)
    .base64()
    .parse(payload);
  const data = Buffer.from(base64, "base64"),
    mime = validate(data);
  const source = m ? "staff" : "reporter";
  const checksum = sha(data);
  // Both write paths already serialize per tenant. Keep identical retries idempotent
  // within one source without revealing the other side's attachment history.
  const found = await tx.evidence.findFirst({
    where: { tenant, ref, source, checksum },
    select: { id: true, scanState: true },
  });
  if (found) return { ...found, duplicate: true };
  const usage = await tx.evidence.aggregate({
    where: { tenant, ref },
    _count: true,
    _sum: { size: true },
  });
  check(
    usage._count < caseCount &&
      (usage._sum.size ?? 0) + data.length <= caseLimit,
    "This case has reached its file limit. Continue with text.",
    409,
  );
  const company = await tx.evidence.aggregate({
    where: { tenant },
    _sum: { size: true },
    _count: true,
  });
  check(
    (company._sum.size ?? 0) + data.length <= workspaceLimit &&
      company._count < 2500,
    "Workspace storage is full. Continue with text.",
    507,
  );
  // A known offline scanner permits sealed, locked intake only. Never downgrade
  // an actual rejection, malformed verdict or timeout to an accepted file.
  const immediate = enabled;
  if (immediate) await scan(data);
  const id = randomUUID();
  const file = {
    id,
    tenant,
    ref,
    source,
    mime,
    checksum,
    size: data.length,
    storage: s3 ? "s3-v2" : "local-v2",
    scanState: immediate ? "clean" : "pending",
    checkedAt: immediate ? new Date() : null,
  };
  await tx.evidence.create({ data: file });
  await audit(
    tx,
    tenant,
    m?.id || "reporter",
    (immediate ? "Evidence scanned and stored " : "Evidence pending scan ") +
      id,
    ref,
  );
  if (!m && !c.quarantined) {
    const access = await tx.access.findMany({
      where: { tenant, ref, excluded: false },
      select: { userId: true },
    });
    const members = await tx.member.findMany({
      where: { tenant, id: { in: access.map((a) => a.userId) } },
    });
    for (const member of members.filter(handler))
      await notify(tx, member, "Evidence added", ref);
  }

  await store(file, data.toString("base64"));
  return { id, scanState: file.scanState };
}

// Read in a tenant scope, then scan without holding a case/session transaction.
// Only a clean verdict for these exact, integrity-checked bytes unlocks a file.
export async function scanPending(tenant: string) {
  if (!enabled) return;
  const batch = await scope(tenant, (tx) =>
    tx.evidence.findMany({
      where: { tenant, scanState: "pending" },
      orderBy: [
        { checkedAt: { sort: "asc", nulls: "first" } },
        { created: "asc" },
      ],
      take: 3,
    }),
  );
  for (const file of batch) {
    let state = "pending";
    try {
      const bytes = await original(file);
      check(validate(bytes) === file.mime);
      await scan(bytes);
      state = "clean";
    } catch (error) {
      if (error instanceof ScanRejected) state = "blocked";
    }
    await scope(tenant, async (tx) => {
      await serialize(tx, tenant);
      const result = await tx.evidence.updateMany({
        where: {
          tenant,
          ref: file.ref,
          id: file.id,
          checksum: file.checksum,
          scanState: "pending",
        },
        data: { scanState: state, checkedAt: new Date() },
      });
      if (result.count && state !== "pending")
        await audit(
          tx,
          tenant,
          "system",
          "Evidence scan " + state + " " + file.id,
          file.ref,
        );
    });
  }
}
