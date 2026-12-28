import { connect } from "node:net";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import type { Incident, Member } from "@prisma/client";
import {
  Tx,
  check,
  seal,
  read,
  audit,
  env,
  Problem,
  str,
  handler,
  notify,
} from "./base";
import { z } from "zod";
const scannerHost = env.CLAM_HOST;
let scannerSocket = env.CLAM_SOCKET;
let scannerCommand: string | undefined;
let scanning = false;
if (
  scannerSocket &&
  (scannerHost ||
    !scannerSocket.startsWith("/") ||
    scannerSocket.includes(".."))
)
  throw Error("Set one absolute local clamd socket or one scanner host.");
if (
  scannerHost &&
  scannerHost !== "127.0.0.1" &&
  scannerHost !== "localhost" &&
  !(env.COMPOSE_LOCAL === "true" && scannerHost === "scanner")
)
  throw Error("Use a local ClamAV service or the isolated Compose scanner.");
export let enabled = !!(scannerHost || scannerSocket);
const scannerPort = z.coerce
  .number()
  .int()
  .min(1)
  .max(65535)
  .parse(env.CLAM_PORT || 3310);
const s3 = env.S3_BUCKET
  ? new S3Client({ endpoint: env.S3_ENDPOINT, forcePathStyle: true })
  : null;
const sha = (data: Buffer) => createHash("sha256").update(data).digest("hex");
export function validate(data: Buffer) {
  check(
    data.length > 0 && data.length <= 5242880,
    "Upload a file up to 5 MB.",
    400,
  );
  for (const [sig, type] of [
    ["89504e470d0a1a0a", "image/png"],
    ["ffd8ff", "image/jpeg"],
    ["255044462d", "application/pdf"],
    ["4f676753", "audio/ogg"],
    ["1a45dfa3", "video/webm"],
  ]) {
    if (data.subarray(0, sig.length / 2).toString("hex") === sig) return type;
  }
  throw new Problem("Unsupported file format.", 400);
}
// Discover only the host's standard local ClamAV services. Never send evidence to an external API.
export async function prepareScanner() {
  if (env.PRIVATE_TEST_SOCKETS !== "true" || process.platform !== "linux")
    return;
  const sample = Buffer.from("SpeakUp startup check. Synthetic text only.");
  const explicit = !!(scannerHost || scannerSocket);
  enabled = false;
  if (explicit) {
    try {
      await streamScan(sample);
      enabled = true;
    } catch {
      /* Keep text intake available. */
    }
    return;
  }
  for (const path of [
    "/run/clamav/clamd.ctl",
    "/run/clamav/clamd.sock",
    "/run/clamd.scan/clamd.sock",
  ]) {
    if (!existsSync(path)) continue;
    scannerSocket = path;
    try {
      await streamScan(sample);
      enabled = true;
      return;
    } catch {
      scannerSocket = undefined;
    }
  }
  const program = "/usr/bin/clamscan";
  if (existsSync(program)) {
    try {
      await commandScan(program, sample);
      scannerCommand = program;
      enabled = true;
    } catch {
      /* No usable definitions or permission. */
    }
  }
}
function commandScan(program: string, data: Buffer) {
  check(!scanning, "Scanner busy. Try again in a moment.", 503);
  scanning = true;
  return new Promise<void>((resolve, reject) => {
    const child = execFile(
      program,
      ["--stdout", "--no-summary", "-"],
      {
        timeout: 14000,
        killSignal: "SIGKILL",
        maxBuffer: 4096,
        env: { NODE_ENV: "production", LANG: "C", PATH: "/usr/bin:/bin" },
      },
      (error, out) => {
        if (!error && out.trim() === "stdin: OK") resolve();
        else
          reject(
            new Problem(
              "File not accepted. Try again later or continue with text.",
              503,
            ),
          );
      },
    );
    child.stdin?.on("error", () => child.kill()).end(data);
  }).finally(() => {
    scanning = false;
  });
}
export function scan(data: Buffer) {
  check(enabled, "Uploads unavailable. Continue with text.", 503);
  return scannerCommand ? commandScan(scannerCommand, data) : streamScan(data);
}
function streamScan(data: Buffer) {
  return new Promise<void>((resolve, reject) => {
    const socket = scannerSocket
      ? connect(scannerSocket)
      : connect(scannerPort, scannerHost);
    const deadline = setTimeout(() => fail(), 6000);
    const fail = () => {
      clearTimeout(deadline);
      socket.destroy();
      reject(
        new Problem(
          "File not accepted. Try again later or continue with text.",
          503,
        ),
      );
    };
    socket.setTimeout(6000, fail).on("error", fail);
    let result = "";
    socket
      .on("connect", () => {
        const length = Buffer.alloc(4);
        length.writeUInt32BE(data.length);
        socket.write(
          Buffer.concat([
            Buffer.from("zINSTREAM\0"),
            length,
            data,
            Buffer.alloc(4),
          ]),
        );
      })
      .on("data", (d) => {
        result += d.toString();
        if (result.length > 1024) return fail();
        if (result.includes("\0")) {
          if (result === "stream: OK\0") {
            clearTimeout(deadline);
            socket.destroy();
            resolve();
          } else fail();
        }
      })
      .on("close", () => {
        if (result !== "stream: OK\0") fail();
      });
  });
}
export async function evidence(tx: Tx, c: Incident, b: any, m?: Member) {
  const { tenant, ref } = c,
    ctx = tenant + ref;
  if (b.action === "download") {
    check(m);
    const f = await tx.evidence.findUniqueOrThrow({
      where: { tenant_ref_id: { tenant, ref, id: str().parse(b.id) } },
    });
    const encrypted =
      f.storage === "s3"
        ? (
            await s3!.send(
              new GetObjectCommand({ Bucket: env.S3_BUCKET, Key: f.id }),
            )
          ).Body!.transformToString()
        : readFile(".local/evidence/" + f.id, "utf8");
    const base64 = read(ctx + f.id, await encrypted);
    check(
      sha(Buffer.from(base64, "base64")) === f.checksum,
      "Integrity check failed.",
      409,
    );
    await audit(tx, tenant, m.id, "Evidence downloaded " + f.id, ref);
    return { base64, mime: f.mime };
  }
  check(enabled, "Uploads unavailable. Continue with text.", 503);
  check(!c.test, "Upload evidence on a submitted report.", 409);
  const base64 = z.string().max(6990508).base64().parse(b.base64);
  const data = Buffer.from(base64, "base64"),
    mime = validate(data);
  await scan(data);
  const id = randomUUID(),
    encrypted = seal(ctx + id, base64);
  if (s3)
    await s3.send(
      new PutObjectCommand({ Bucket: env.S3_BUCKET, Key: id, Body: encrypted }),
    );
  else {
    await mkdir(".local/evidence", { recursive: true, mode: 0o700 });
    await writeFile(".local/evidence/" + id, encrypted, {
      flag: "wx",
      mode: 0o600,
    });
  }
  await tx.evidence.create({
    data: {
      tenant,
      ref,
      id,
      checksum: sha(data),
      mime,
      size: data.length,
      storage: s3 ? "s3" : "local",
    },
  });
  await audit(tx, tenant, m?.id || "reporter", "Evidence stored " + id, ref);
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
  return { id };
}
