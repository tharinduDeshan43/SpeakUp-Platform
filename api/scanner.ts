import { connect } from "node:net";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { z } from "zod";
import { env, check, Problem } from "./base";

// Only an explicit positive signature verdict is terminal. Transport errors retry.
export class ScanRejected extends Problem {
  constructor() {
    super("File not accepted by the security scanner.", 422);
  }
}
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
// Discover only the host's standard local ClamAV services. Never send evidence to an external API.
export async function prepareScanner() {
  if (scanning) return;
  const discover =
    env.PRIVATE_TEST_SOCKETS === "true" && process.platform === "linux";
  const sample = Buffer.from("SpeakUp startup check. Synthetic text only.");
  const explicit = !!(scannerHost || env.CLAM_SOCKET);
  if (!explicit && !discover) return;
  enabled = false;
  scannerCommand = undefined;
  scannerSocket = env.CLAM_SOCKET;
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
    "/run/clamav/clamd",
    "/run/clamd/clamd.sock",
    "/run/clamd/clamd.ctl",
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
  for (const program of ["/usr/bin/clamscan", "/usr/local/bin/clamscan"]) {
    if (!existsSync(program)) continue;
    try {
      await commandScan(program, sample);
      scannerCommand = program;
      enabled = true;
      return;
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
        else if (error?.code === 1 && / FOUND$/.test(out.trim()))
          reject(new ScanRejected());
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
export async function scan(data: Buffer) {
  check(enabled, "Uploads unavailable. Continue with text.", 503);
  if (scannerCommand && scanning)
    throw new Problem("Scanner busy. Try again in a moment.", 503);
  try {
    await (scannerCommand
      ? commandScan(scannerCommand, data)
      : streamScan(data));
  } catch (error) {
    // An outage rejects this upload. Re-probe the configured service on the
    // next sweep, keeping subsequent uploads locked until it recovers.
    if (!(error instanceof ScanRejected)) enabled = false;
    throw error;
  }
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
          } else if (/^stream: [^\0]+ FOUND\0$/.test(result)) {
            clearTimeout(deadline);
            socket.destroy();
            reject(new ScanRejected());
          } else fail();
        }
      })
      .on("close", () => {
        if (result !== "stream: OK\0") fail();
      });
  });
}
