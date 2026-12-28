import { Queue, Worker } from "bullmq";
import { captureNotice } from "./delivery";
import { isDemoMailbox, testInbox, testMailer } from "./resend-test";
import { env, scope, serialize, live } from "./base";
// Virtualmin needs no extra process. Compose can delegate the same durable jobs to BullMQ.
export const configured =
  env.QUEUE_HOST === "redis" && env.COMPOSE_LOCAL === "true";
const settings = {
  connection: { host: "redis", port: 6379, connectTimeout: 2000 },
  prefix: "speakup",
};
const queue = configured ? new Queue("notices", settings) : undefined;
export async function dispatch(
  tenant: string,
  id: string,
  send?: (address: string) => Promise<unknown>,
) {
  return scope(tenant, async (tx) => {
    await serialize(tx, tenant);
    const where = { tenant_id: { tenant, id } };
    const n = await tx.notice.findUnique({ where });
    if (!n || n.sent || n.tries >= 5 || n.retry > new Date()) return;
    const recipient = await tx.member.findUnique({
      where: { tenant_id: { tenant, id: n.userId } },
    });
    const grant =
      n.ref &&
      (await tx.access.findFirst({
        where: { tenant, ref: n.ref, userId: n.userId, excluded: false },
      }));
    if (!recipient || !live(recipient) || !grant) {
      await tx.notice.update({ where, data: { tries: 5 } });
      return;
    }
    try {
      if (send) await send(recipient.email);
      else {
        const inbox =
          recipient.email === "intake@abc-holdings.invalid"
            ? testInbox()
            : undefined;
        const directory =
          inbox && n.created.getTime() >= inbox.enabledAt
            ? await tx.directory.findUnique({ where: { id: tenant } })
            : null;
        if (
          inbox &&
          directory?.demo &&
          isDemoMailbox(directory.slug, recipient.email)
        ) {
          await testMailer(inbox).notice(n.id);
        } else await captureNotice(recipient.email);
      }
      await tx.notice.update({ where, data: { sent: new Date() } });
    } catch {
      await tx.notice.update({
        where,
        data: {
          tries: { increment: 1 },
          retry: new Date(Date.now() + 60000 * 2 ** n.tries),
        },
      });
    }
  });
}
if (configured) {
  const worker = new Worker(
    "notices",
    async (job) => {
      const { tenant, id } = job.data;
      await dispatch(tenant, id);
    },
    settings,
  );
  worker.on("error", () => console.error("Queue unavailable"));
  queue!.on("error", () => console.error("Queue unavailable"));
}
export async function pushNotices(tenant: string) {
  const batch = await scope(tenant, (tx) =>
    tx.notice.findMany({
      where: {
        tenant,
        sent: null,
        retry: { lte: new Date() },
        tries: { lt: 5 },
      },
      select: { id: true },
      take: 100,
    }),
  );
  for (const { id } of batch) {
    if (!queue) {
      await dispatch(tenant, id);
      continue;
    }
    await queue.add(
      "deliver",
      { tenant, id },
      { jobId: id, removeOnComplete: true, removeOnFail: true },
    );
  }
}
