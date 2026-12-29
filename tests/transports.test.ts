import { it, expect, afterAll, vi } from "vitest";
import { createServer } from "node:net";
import { once } from "node:events";
import nodemailer from "nodemailer";
import { PNG } from "pngjs";
import { readFile } from "node:fs/promises";
import { db, scope, token, mac } from "../api/base";
import { messages } from "../api/delivery";

afterAll(() => db.$disconnect());
it("sends only a synthetic sign-in code and generic notice through a loopback SMTP capture", async () => {
  const captured: string[] = [];
  const server = createServer((socket) => {
    socket.write("220 localhost\r\n");
    let pending = "",
      inBody = false,
      message = "";
    socket.on("data", (bytes) => {
      pending += bytes.toString();
      while (pending.includes("\r\n")) {
        const split = pending.indexOf("\r\n"),
          line = pending.slice(0, split);
        pending = pending.slice(split + 2);
        if (inBody) {
          if (line !== ".") {
            message += line + "\n";
            continue;
          }
          captured.push(message);
          message = "";
          inBody = false;
        } else if (line === "DATA") {
          inBody = true;
          socket.write("354 go ahead\r\n");
          continue;
        } else if (line === "QUIT") {
          socket.end("221 bye\r\n");
          return;
        }
        socket.write("250 ok\r\n");
      }
    });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const port = (server.address() as { port: number }).port;
    const mail = messages(
      nodemailer.createTransport({ host: "127.0.0.1", port, ignoreTLS: true }),
      "no-reply@speakup.invalid",
    );
    await mail.signIn("owner@synthetic.invalid", "sample-site", "12457860");
    await mail.update("intake@synthetic.invalid");
    expect(captured).toHaveLength(2);
    for (const raw of captured) {
      expect(raw).toContain("multipart/alternative");
      expect(raw).toContain("Content-Type: text/plain");
      expect(raw).toContain("Content-Type: text/html");
    }
    expect(captured[0]).toContain("12457860");
    expect(captured[0]).toContain("sample-site");
    expect(captured[1]).toContain("Workspace update");
    expect(captured[1]).not.toMatch(/12457860|sample-site|SU-/);
  } finally {
    server.close();
  }
});

it("checks the scan protocol, rejection, timeout, encrypted storage and grant-bound retrieval", async () => {
  // A loopback protocol fixture in this test process only, never a real virus scan.
  let verdict = "stream: OK\0";
  const scanner = createServer((socket) => {
    let input = Buffer.alloc(0);
    socket.on("data", (bytes) => {
      input = Buffer.concat([input, bytes]);
      if (input.length < 14) return;
      expect(input.subarray(0, 10).toString()).toBe("zINSTREAM\0");
      const size = input.readUInt32BE(10);
      if (input.length < 18 + size) return;
      expect(input.readUInt32BE(14 + size)).toBe(0);
      if (verdict) socket.end(verdict);
    });
  });
  scanner.listen(0, "127.0.0.1");
  await once(scanner, "listening");
  vi.stubEnv("CLAM_HOST", "127.0.0.1");
  vi.stubEnv("CLAM_PORT", String((scanner.address() as { port: number }).port));
  vi.stubEnv("S3_BUCKET", "");
  try {
    const { service } = await import("../api/service");
    const slug = "singapore-services",
      secret = token();
    const { ref } = await service("portal", "report", {
      slug,
      secret,
      mode: "Anonymous",
      category: "Theft",
      description: "Synthetic protocol test",
    });
    const base64 = PNG.sync
      .write(new PNG({ width: 1, height: 1 }))
      .toString("base64");
    const upload = (payload = base64) =>
      service("portal", "mail", {
        slug,
        ref,
        secret,
        action: "upload",
        base64: payload,
      });
    const { id } = await upload();
    const dir = await db.directory.findUniqueOrThrow({ where: { slug } });
    expect(
      await readFile(
        [".local/evidence/v2", dir.id, ref, "images", id].join("/"),
        "utf8",
      ),
    ).not.toContain(base64);
    expect(await upload()).toMatchObject({
      id,
      duplicate: true,
      scanState: "clean",
    });
    const session = async (site: string) => {
      const { id: tenant } = await db.directory.findUniqueOrThrow({
        where: { slug: site },
      });
      const key = token();
      await scope(tenant, async (tx) => {
        const member = await tx.member.findFirstOrThrow({
          where: { tenant, role: "Intake", active: true, verified: true },
        });
        const ends = new Date(Date.now() + 60000);
        await tx.session.create({
          data: {
            tenant,
            hash: mac(key),
            userId: member.id,
            expires: ends,
            ends,
          },
        });
      });
      return tenant + "." + key;
    };
    const staff = await session(slug),
      other = await session("abc-holdings");
    const download = (cookie: string) =>
      service("staff", "case", { ref, id, action: "download" }, cookie);
    expect((await download(staff)).base64).toBe(base64);
    await expect(download(other)).rejects.toThrow();
    await expect(
      service("portal", "mail", { slug, ref, secret, action: "download", id }),
    ).rejects.toThrow();
    const different = PNG.sync
      .write(new PNG({ width: 3, height: 1 }))
      .toString("base64");
    verdict = "stream: Synthetic blocked file FOUND\0";
    await expect(upload(different)).rejects.toThrow("File not accepted");
    verdict = "";
    await expect(upload(different)).rejects.toThrow("File not accepted");
    expect(
      (await service("staff", "case", { action: "detail", ref }, staff)).files,
    ).toHaveLength(1);
    expect(
      (await service("portal", "mail", { slug, ref, secret })).description,
    ).toBe("Synthetic protocol test");
    for (const cookie of [staff, other])
      await service("staff", "logout", {}, cookie);
  } finally {
    scanner.close();
    vi.unstubAllEnvs();
  }
});
