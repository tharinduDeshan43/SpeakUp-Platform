import { expect, it, vi, afterAll } from "vitest";
import { randomUUID, createHash } from "node:crypto";
import { writeFile, mkdir, readFile } from "node:fs/promises";
import { PNG } from "pngjs";
import { db, scope, token, mac, seal } from "../api/base";
import { service } from "../api/service";
import { scanPending, validate } from "../api/evidence";
import { evidenceKey } from "../shared/evidence-key.mjs";

const fixture = vi.hoisted(() => ({ online: false, result: "clean" }));
vi.mock("../api/scanner", async (original) => {
  const real = await original<typeof import("../api/scanner")>();
  return {
    ...real,
    get enabled() {
      return fixture.online;
    },
    scan: async () => {
      if (!fixture.online || fixture.result === "timeout")
        throw new Error("Timeout");
      if (fixture.result === "reject") throw new real.ScanRejected();
    },
  };
});
afterAll(() => db.$disconnect());

function box(kind: string, data: Buffer | string) {
  const body = Buffer.from(data);
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length + 8);
  head.write(kind, 4);
  return Buffer.concat([head, body]);
}
const mp4 = Buffer.concat([
  box("ftyp", "isom0000iso2"),
  box("moov", box("trak", box("mdia", box("hdlr", "00000000vide")))),
  box("mdat", "Synthetic"),
]);
const pdf = Buffer.from(
  "%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\nstartxref\n0\n%%EOF\n",
);
const png = (w: number) => PNG.sync.write(new PNG({ width: w, height: 1 }));
it("recognizes supported containers and rejects empty, spoofed and truncated media", () => {
  expect(validate(mp4)).toBe("video/mp4");
  expect(validate(pdf)).toBe("application/pdf");
  expect(validate(png(2))).toBe("image/png");
  expect(
    validate(
      Buffer.from(
        "UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA",
        "base64",
      ),
    ),
  ).toBe("image/webp");
  for (const bytes of [
    Buffer.alloc(0),
    mp4.subarray(0, -1),
    png(1).subarray(0, 8),
    pdf.subarray(0, 10),
    Buffer.from("MZ file.pdf"),
    Buffer.from("<svg/>"),
    Buffer.from("1a45dfa3", "hex"),
  ])
    expect(() => validate(bytes)).toThrow();
  expect(() =>
    evidenceKey({
      storage: "local-v2",
      tenant: "../",
      ref: "SU-ABC123456789",
      id: randomUUID(),
      mime: "image/png",
    }),
  ).toThrow();
});

it("locks offline files, keeps staff evidence private, and unlocks only after a clean retry", async () => {
  const slug = "singapore-services",
    secret = token();
  const { ref } = await service("portal", "report", {
    slug,
    secret,
    mode: "Anonymous",
    category: "Theft",
    description: "Synthetic file lifecycle",
  });
  const { id: tenant } = await db.directory.findUniqueOrThrow({
    where: { slug },
  });
  const key = token();
  await scope(tenant, async (tx) => {
    const m = await tx.member.findFirstOrThrow({
      where: { tenant, active: true, verified: true, role: "Intake" },
    });
    const ends = new Date(Date.now() + 120000);
    await tx.session.create({
      data: { tenant, hash: mac(key), userId: m.id, expires: ends, ends },
    });
  });
  const session = tenant + "." + key;
  const staff = (action: string, fields = {}) =>
    service("staff", "case", { ref, action, ...fields }, session);
  const mailbox = (fields = {}) =>
    service("portal", "mail", { slug, ref, secret, ...fields });
  const upload = (bytes: Buffer) =>
    mailbox({
      action: "upload",
      name: "private-name",
      scanState: "clean",
      source: "staff",
      base64: bytes.toString("base64"),
    });
  const first = await upload(pdf);
  expect(first.scanState).toBe("pending");
  const stored = await scope(tenant, (tx) =>
    tx.evidence.findFirstOrThrow({ where: { tenant, ref, id: first.id } }),
  );
  expect(stored.source).toBe("reporter");
  const path = evidenceKey(stored);
  expect(path).toBe(["v2", tenant, ref, "documents", first.id].join("/"));
  const sealed = await readFile(".local/evidence/" + path, "utf8");
  expect(sealed).not.toContain(pdf.toString("base64"));
  expect(JSON.stringify(stored)).not.toContain("private-name");
  const download = () => staff("download", { id: first.id });
  await expect(download()).rejects.toMatchObject({ status: 423 });
  expect((await mailbox()).files).toHaveLength(1);
  expect((await mailbox()).files[0]).not.toHaveProperty("checksum");
  fixture.online = true;
  fixture.result = "timeout";
  await scanPending(tenant);
  await expect(download()).rejects.toMatchObject({ status: 423 });
  fixture.result = "clean";
  await scanPending(tenant);
  expect((await download()).base64).toBe(pdf.toString("base64"));
  fixture.online = false;
  const video = await staff("upload", { base64: mp4.toString("base64") });
  expect(video.scanState).toBe("pending");
  expect((await mailbox()).files).toHaveLength(1);
  expect((await staff("detail")).files).toHaveLength(2);
  fixture.online = true;
  fixture.result = "reject";
  await scanPending(tenant);
  await expect(staff("download", { id: video.id })).rejects.toMatchObject({
    status: 423,
  });
  expect(
    (await staff("detail")).files.find((f: any) => f.id === video.id).scanState,
  ).toBe("blocked");
  fixture.result = "clean";
  await scanPending(tenant);
  await expect(staff("download", { id: video.id })).rejects.toMatchObject({
    status: 423,
  });
  const legacy = randomUUID();
  const bytes = png(1);
  await mkdir(".local/evidence", { recursive: true, mode: 0o700 });
  await writeFile(
    ".local/evidence/" + legacy,
    seal(tenant + ref + legacy, bytes.toString("base64")),
    { flag: "wx", mode: 0o600 },
  );
  await scope(tenant, (tx) =>
    tx.evidence.create({
      data: {
        tenant,
        ref,
        id: legacy,
        storage: "local",
        checksum: createHash("sha256").update(bytes).digest("hex"),
        mime: "image/png",
        size: bytes.length,
      },
    }),
  );
  expect((await staff("download", { id: legacy })).base64).toBe(
    bytes.toString("base64"),
  );
  expect((await mailbox()).files).toHaveLength(1);
  for (let i = 2; i <= 8; i++) await upload(png(i));
  await expect(upload(png(9))).rejects.toMatchObject({ status: 409 });
  expect(await upload(pdf)).toMatchObject({ duplicate: true, id: first.id });
  // An altered encrypted object must never be returned.
  await writeFile(
    ".local/evidence/" + path,
    seal(tenant + ref + first.id, png(8).toString("base64")),
  );
  try {
    await expect(download()).rejects.toThrow("Integrity check failed");
  } finally {
    await writeFile(".local/evidence/" + path, sealed);
  }
  await service("staff", "logout", {}, session);
});
