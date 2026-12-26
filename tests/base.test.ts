import { afterAll, expect, it } from "vitest";
import { db, scope, token, seal, read, audit, deadlines } from "../api/base";
afterAll(() => db.$disconnect());
it("uses a restricted role and rejects cross-tenant links, blind reads, writes and audit tampering", async () => {
  const [role] = await db.$queryRaw<
    any[]
  >`SELECT rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user`;
  expect(role).toEqual({ rolsuper: false, rolbypassrls: false });
  const [a, b] = await Promise.all(
    [1, 2].map(() =>
      db.directory.create({ data: { slug: "test-" + token().toLowerCase() } }),
    ),
  );
  const m = await scope(a.id, (tx) =>
    tx.member.create({
      data: {
        tenant: a.id,
        name: "test",
        role: "Owner",
        email: "test@fiction.invalid",
      },
    }),
  );
  expect(await db.member.count()).toBe(0);
  expect(await scope(b.id, (tx) => tx.member.count())).toBe(0);
  await expect(
    scope(b.id, (tx) => tx.member.create({ data: { ...m, id: token() } })),
  ).rejects.toThrow();
  await expect(
    scope(b.id, (tx) =>
      tx.session.create({
        data: {
          tenant: b.id,
          userId: m.id,
          hash: token(),
          expires: new Date(),
          ends: new Date(),
        },
      }),
    ),
  ).rejects.toThrow();
  await scope(a.id, (tx) => audit(tx, a.id, m.id, "Test"));
  await expect(scope(a.id, (tx) => tx.event.deleteMany())).rejects.toThrow();
});
it("authenticates ciphertext in its original context only", () => {
  const ciphertext = seal("a", "private");
  expect(read("a", ciphertext)).toBe("private");
  expect(() => read("b", ciphertext)).toThrow();
});
it("uses local calendar arithmetic for leap days, month ends and daylight savings", () => {
  expect(
    deadlines(new Date("2023-11-30T11:00Z"), {
      zone: "Europe/Berlin",
      days: 7,
      months: 3,
    }).feedbackDue.toISOString(),
  ).toBe("2024-02-29T11:00:00.000Z");
  expect(
    deadlines(new Date("2025-03-27T11:00Z"), {
      zone: "Europe/Berlin",
      days: 7,
      months: 3,
    }).ackDue.toISOString(),
  ).toBe("2025-04-03T10:00:00.000Z");
});
