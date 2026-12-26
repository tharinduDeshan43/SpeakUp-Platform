import { it, expect, afterAll } from "vitest";
import { scope, db, token, mac, serialize } from "../api/base";
import { service } from "../api/service";
import { login, challenge } from "../api/accounts";
import { readFile } from "node:fs/promises";
afterAll(() => db.$disconnect());
async function sign(role: string, slug: string) {
  const email = role + "@" + slug + ".invalid";
  await challenge(slug, email);
  const code = (
    await readFile(".local/mail/" + mac(slug + ":" + email) + ".txt", "utf8")
  ).split("\n")[1];
  const cookie = await login(slug, email, code);
  return {
    cookie,
    call: (op: string, b: any = {}) => service("staff", op, b, cookie),
  };
}
it("separates tenants, prevents role elevation, checks assignment expiry, timeout and audit hashes", async () => {
  const slug = "ceylon-technologies",
    secret = token();
  const { ref } = await service("portal", "report", {
    slug,
    secret,
    category: "Other concerns",
    description: "Synthetic boundary test",
    mode: "Anonymous",
  });
  const a = await sign("intake", slug),
    b = await sign("intake", "gulf-services"),
    partner = await sign("partner", slug);
  const tenant = a.cookie.split(".")[0];
  expect((await a.call("me")).cases.some((x: any) => x.ref === ref)).toBe(true);
  expect((await b.call("me")).cases.some((x: any) => x.ref === ref)).toBe(
    false,
  );
  for (const u of [b, partner])
    for (const action of [
      "detail",
      "download",
      "identity",
      "Export",
      "Assign",
    ]) {
      await expect(
        u.call("case", { action, ref, id: "none" }),
      ).rejects.toThrow();
    }
  await expect(
    a.call("manage", { action: "invite", role: "Owner" }),
  ).rejects.toThrow();
  await expect(
    service("portal", "mail", { slug: "gulf-services", secret, ref }),
  ).rejects.toThrow();
  const id = await scope(tenant, async (tx) => {
    const x = await tx.member.create({
      data: {
        tenant,
        name: "Short Test",
        role: "External",
        email: token() + "@short.invalid",
        expiry: new Date(Date.now() + 60000),
        verified: true,
      },
    });
    await tx.session.create({
      data: {
        tenant,
        userId: x.id,
        hash: mac(secret),
        expires: new Date(Date.now() + 60000),
        ends: new Date(Date.now() + 60000),
      },
    });
    return x.id;
  });
  const external = () =>
    service("staff", "case", { action: "detail", ref }, tenant + "." + secret);
  await a.call("case", { ref, action: "Assign", id });
  expect((await external()).ref).toBe(ref);
  await scope(tenant, (tx) =>
    tx.member.update({
      where: { tenant_id: { tenant, id } },
      data: { expiry: new Date(0) },
    }),
  );
  await expect(external()).rejects.toThrow();
  await scope(tenant, async (tx) => {
    await serialize(tx, tenant);
    await tx.session.update({
      where: { tenant_hash: { tenant, hash: mac(a.cookie.split(".")[1]) } },
      data: { expires: new Date(0) },
    });
    const events = await tx.event.findMany({
      where: { tenant },
      orderBy: { seq: "asc" },
    });
    let previous = "";
    for (const e of events) {
      expect(e.hash).toBe(
        mac(
          JSON.stringify([
            tenant,
            previous,
            e.actor,
            e.action,
            e.ref,
            e.created,
          ]),
        ),
      );
      previous = e.hash;
    }
  });
  await expect(a.call("me")).rejects.toThrow("expired");
});
