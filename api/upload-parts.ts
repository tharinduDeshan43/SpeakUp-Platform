import { randomUUID } from "node:crypto";
import { z } from "zod";
import { check, mac, read, seal } from "./base";
import { fileLimit, uploadPartLength } from "../shared/assets";

// The test gateway runs a single application process. Keep at most one
// encrypted, short-lived assembly per case and uploader. No partial files
// are persisted. A restart requires selecting the file again.
const active = new Map<
  string,
  {
    id: string;
    next: number;
    total: number;
    parts: string[];
    timer: NodeJS.Timeout;
  }
>();
const shape = z.object({
  id: z.uuid().optional(),
  offset: z.number().int().nonnegative(),
  total: z
    .number()
    .int()
    .gt(uploadPartLength)
    .max(Math.ceil(fileLimit / 3) * 4),
});
function owner(tenant: string, ref: string, b: any, staffId?: string) {
  return mac(
    JSON.stringify([
      "upload",
      tenant,
      ref,
      staffId ? ["staff", staffId] : ["mail", b.form ?? "", b.secret],
    ]),
  );
}

// Count one file against the mailbox limit. Only an expected continuation
// bound to the same mailbox credentials qualifies. The request limit and
// the full mailbox / staff authorization checks still run on every part.
export function continuesMailboxUpload(tenant: string, b: any) {
  if (
    b.action !== "upload" ||
    typeof b.part?.id !== "string" ||
    typeof b.ref !== "string" ||
    typeof b.secret !== "string"
  )
    return false;
  const entry = active.get(owner(tenant, b.ref.trim().toUpperCase(), b));
  return (
    !!entry &&
    entry.id === b.part.id &&
    entry.next === b.part.offset &&
    entry.total === b.part.total
  );
}

export function acceptPart(
  tenant: string,
  ref: string,
  b: any,
  staffId?: string,
) {
  const { id, offset, total } = shape.parse(b.part);
  const part = z.string().min(4).max(uploadPartLength).base64().parse(b.base64);
  const next = offset + part.length;
  check(
    total % 4 === 0 &&
      next <= total &&
      (next === total ||
        (part.length === uploadPartLength && !part.includes("="))),
    "Incomplete file part.",
    400,
  );
  const key = owner(tenant, ref, b, staffId);
  let entry = active.get(key);
  if (offset === 0 && !id) {
    check(
      entry || active.size < 8,
      "Uploads are busy. Try again in two minutes.",
      503,
    );
    if (entry) clearTimeout(entry.timer);
    entry = {
      id: randomUUID(),
      next: 0,
      total,
      parts: [],
      timer: setTimeout(() => active.delete(key), 120000).unref(),
    };
    active.set(key, entry);
  } else {
    check(
      entry &&
        entry.id === id &&
        entry.next === offset &&
        entry.total === total,
      "Upload interrupted. Select the file again.",
      409,
    );
  }
  if (next < total) {
    entry.parts.push(seal("upload:" + entry.id + ":" + offset, part));
    entry.next = next;
    entry.timer.refresh();
    return { uploadId: entry.id, next };
  }
  clearTimeout(entry.timer);
  active.delete(key);
  return (
    entry.parts
      .map((value, i) =>
        read("upload:" + entry.id + ":" + i * uploadPartLength, value),
      )
      .join("") + part
  );
}
