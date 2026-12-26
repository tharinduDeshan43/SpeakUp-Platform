import { it, expect, afterAll } from "vitest";
import { db, scope, token } from "../api/base";
import { dispatch } from "../api/outbox";
import { service } from "../api/service";
afterAll(() => db.$disconnect());
it("commits independently of delivery, backs off and excludes cancelled access", async () => {
  const slug = "singapore-services";
  const { id: tenant } = await db.directory.findUniqueOrThrow({
    where: { slug },
  });
  const body = {
    slug,
    category: "Other concerns",
    secret: token(),
    description: "Fictional report",
    mode: "Anonymous",
  };
  const { ref } = await service("portal", "report", body);
  const n = await scope(tenant, (tx) =>
    tx.notice.findFirstOrThrow({ where: { tenant, ref } }),
  );
  let calls = 0;
  await dispatch(tenant, n.id, async () => {
    calls++;
    throw Error("Offline");
  });
  await dispatch(tenant, n.id, async () => {
    calls++;
  });
  expect(calls).toBe(1);
  expect(
    (await service("portal", "mail", { ref, slug, secret: body.secret })).ref,
  ).toBe(ref);
  await scope(tenant, async (tx) => {
    await tx.notice.update({
      where: { tenant_id: { tenant, id: n.id } },
      data: { retry: new Date(0) },
    });
    await tx.access.updateMany({
      where: { tenant, ref, userId: n.userId },
      data: { excluded: true },
    });
  });
  await dispatch(tenant, n.id, async () => {
    calls++;
  });
  expect(calls).toBe(1);
  expect(
    (
      await scope(tenant, (tx) =>
        tx.notice.findFirstOrThrow({ where: { tenant, id: n.id } }),
      )
    ).tries,
  ).toBe(5);
});
