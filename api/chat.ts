import { z } from "zod";
import { mac, read, same, type Surface, type Tx } from "./base";
import { chatKinds } from "../shared/chat";

// Only an already-open conversation gets its own polling quota. This tag
// cannot open a mailbox or replace the staff session or case access check.
export function chatTag(surface: Surface, b: any, session: string) {
  return mac(
    JSON.stringify([
      "poll-v1",
      surface,
      String(b.ref).trim().toUpperCase(),
      surface === "portal" ? [b.slug, b.form ?? "", b.secret] : session,
    ]),
  );
}
export function verifiedPoll(surface: Surface, b: any, session: string) {
  return (
    (surface === "portal" || surface === "staff") &&
    typeof b.ref === "string" &&
    typeof b.tag === "string" &&
    /^[a-f0-9]{64}$/.test(b.tag) &&
    same(b.tag, chatTag(surface, b, session))
  );
}

// Visible entries are append-only. Recheck the boundary row on each read
// to recover from stale tabs, reordered commits and changed histories.
export async function conversation(
  tx: Tx,
  tenant: string,
  ref: string,
  cursor?: unknown,
) {
  const { count, last } =
    cursor === undefined
      ? { count: 0, last: "" }
      : z
          .object({
            count: z.number().int().min(0).max(2147483647),
            last: z.string().max(64),
          })
          .parse(cursor);
  const where = { tenant, ref, kind: { in: chatKinds } };
  const orderBy = [{ created: "asc" as const }, { id: "asc" as const }];
  const select = { id: true, kind: true, created: true, text: true };
  let rows = await tx.entry.findMany({
    where,
    orderBy,
    select,
    skip: Math.max(0, count - 1),
  });
  const reset = count > 0 && rows[0]?.id !== last;
  if (reset) rows = await tx.entry.findMany({ where, orderBy, select });
  else if (count) rows.shift();
  return {
    reset,
    messages: rows.map((e) => ({ ...e, text: read(tenant + ref, e.text) })),
  };
}
