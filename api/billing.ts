import { DateTime } from "luxon";
import { z } from "zod";
import type { Member } from "@prisma/client";
import {
  audit,
  check,
  db,
  mac,
  scope,
  serialize,
  slug,
  str,
  type Tx,
} from "./base";
import type { PaymentProvider } from "./providers";
import { checkoutClient, sandboxSession } from "./stripe";

export async function billing(tx: Tx, m: Member, b: any) {
  const { tenant, role } = m;
  check(["Owner", "Finance", "Partner"].includes(role));
  const w = await tx.workspace.findUniqueOrThrow({ where: { tenant } });
  const invoices = await tx.invoice.findMany({
    where: { tenant },
    orderBy: { created: "desc" },
  });
  const open = invoices.find((i) => ["Open", "Failed"].includes(i.state));
  const paid = invoices.find((i) => i.state === "Paid");
  const active = !!paid?.validUntil && paid.validUntil > new Date();
  if (!b.action)
    return {
      plan: w.plan,
      size: w.size,
      trialEnds: w.trialEnds,
      validUntil: paid?.validUntil,
      status: active
        ? "Active"
        : !paid && w.trialEnds && w.trialEnds > new Date()
          ? "Trial"
          : "Expired",
      plans: await tx.price.findMany({ orderBy: { cap: "asc" } }),
      ...(role === "Partner"
        ? {}
        : {
            sandbox: !!checkoutClient,
            invoices: invoices.map(({ tenant, issuer, checkoutId, ...i }) => ({
              ...i,
              checkoutStarted: !!checkoutId,
            })),
          }),
    };
  check(role !== "Partner");
  if (
    b.action === "checkout" ||
    b.action === "refresh" ||
    (b.action === "cancel" && open?.checkoutId)
  ) {
    check(open && b.id === open.id, "Check the open invoice.", 409);
    check(checkoutClient, "Stripe test checkout is not configured.", 503);
    const result = await sandboxSession(
      checkoutClient.checkout.sessions,
      open,
      b.action,
    );
    if (result.state === "paid") {
      return recordInTransaction(
        tx,
        {
          tenant,
          invoice: open.id,
          eventId: result.eventId,
          minorUnits: open.amount,
          currency: open.currency,
          state: "paid",
          occurred: new Date(),
        },
        "stripe-test-checkout",
      );
    }
    if (result.state === "open") {
      if (!open.checkoutId) {
        await tx.invoice.update({
          where: { tenant_id: { tenant, id: open.id } },
          data: { checkoutId: result.id },
        });
        await audit(tx, tenant, m.id, "Started sandbox checkout " + open.id);
      }
      return {
        status: result.state,
        ...(b.action === "checkout" ? { url: result.url } : {}),
      };
    }
    if (b.action !== "cancel") return { status: "expired" };
  }
  if (b.action === "cancel") {
    check(open && open.id === b.id, "No outstanding invoice to cancel.", 409);
    await tx.invoice.update({
      where: { tenant_id: { tenant, id: open.id } },
      data: { state: "Cancelled" },
    });
    await audit(tx, tenant, m.id, "Cancelled invoice " + open.id);
    return { cancelled: true };
  }
  check(!open, "Cancel or settle the current invoice first.", 409);
  const plan = await tx.price.findUniqueOrThrow({
    where: { id: str(40).parse(b.plan) },
  });
  check(w.size <= plan.cap, "Plan does not cover your headcount.", 400);
  if (b.action === "change") {
    check(
      !paid && w.trialEnds && w.trialEnds > new Date(),
      "The trial has ended.",
      409,
    );
    await tx.workspace.update({ where: { tenant }, data: { plan: plan.id } });
    await audit(tx, tenant, m.id, "Trial plan " + plan.id);
    return { changed: true };
  }
  check(b.action === "issue", "Unknown billing operation.", 400);
  const months = z.union([z.literal(1), z.literal(12)]).parse(b.months);
  const amount = plan.usd * months * 100;
  check(
    amount > 0 && b.amount === amount,
    "Check the latest price before issuing an invoice.",
    409,
  );
  check(
    !active || w.plan === plan.id,
    "Only the current plan can renew during an active term.",
    409,
  );
  const { id } = await tx.invoice.create({
    data: { tenant, issuer: m.id, plan: plan.id, amount, months },
  });
  await audit(tx, tenant, m.id, "Issued invoice " + id);
  return { id };
}

type Verified = Awaited<ReturnType<PaymentProvider["verify"]>>;
async function record(event: Verified, actor: string) {
  const { tenant } = event;
  return scope(tenant, async (tx) => {
    await serialize(tx, tenant);
    return recordInTransaction(tx, event, actor);
  });
}
async function recordInTransaction(tx: Tx, event: Verified, actor: string) {
  const { tenant } = event;
  const { eventId, invoice, state, occurred } = event;
  const where = { tenant_id: { tenant, id: invoice } };
  const item = await tx.invoice.findUnique({ where });
  check(
    item &&
      item.amount === event.minorUnits &&
      item.currency === event.currency,
    "Check the invoice number, currency and total.",
    409,
  );
  const prior = await tx.paymentEvent.findUnique({
    where: { tenant_eventId: { tenant, eventId } },
  });
  if (prior) {
    check(
      prior.invoice === invoice && prior.state === state,
      "Payment reference already in use.",
      409,
    );
    return { status: "duplicate" };
  }
  check(
    item.state !== "Cancelled",
    "Cancelled invoice requires reconciliation.",
    409,
  );
  check(
    !item.checkoutId || !actor.startsWith("operator-"),
    "Cancel the Stripe checkout first.",
    409,
  );
  const latest = await tx.paymentEvent.findFirst({
    where: { tenant, invoice },
    orderBy: { occurred: "desc" },
  });
  await tx.paymentEvent.create({
    data: { tenant, eventId, invoice, state, occurred },
  });
  if (item.state === "Paid" || (latest && occurred < latest.occurred)) {
    await audit(tx, tenant, actor, "Ignored obsolete event for " + invoice);
    return { status: "ignored" };
  }
  if (state === "failed") {
    await tx.invoice.update({ where, data: { state: "Failed" } });
    await audit(tx, tenant, actor, "Payment failed " + invoice);
    return { status: "failed" };
  }
  const last = await tx.invoice.findFirst({
    where: { tenant, state: "Paid" },
    orderBy: { validUntil: "desc" },
  });
  const start =
    last?.validUntil && last.validUntil > occurred ? last.validUntil : occurred;
  const validUntil = DateTime.fromJSDate(start, { zone: "UTC" })
    .plus({ months: item.months })
    .toJSDate();
  await tx.invoice.update({
    where,
    data: { state: "Paid", paid: occurred, validUntil },
  });
  await tx.workspace.update({
    where: { tenant },
    data: { billing: "Prepaid", plan: item.plan },
  });
  await audit(tx, tenant, actor, "Payment recorded " + invoice);
  return { status: "paid", validUntil };
}
// Only the separate platform service may call this after authenticating an operator.
export async function confirmTransfer(actor: string, b: any) {
  const { site, invoice, amount, reference } = z
    .object({
      site: slug,
      invoice: z.uuid(),
      amount: z.number().int().positive(),
      reference: z
        .string()
        .trim()
        .toUpperCase()
        .regex(/^[A-Z0-9-]{6,80}$/),
    })
    .parse(b);
  const dir = await db.directory.findUnique({ where: { slug: site } });
  check(dir && site !== "platform", "Check the company site.", 404);
  const outcome = await record(
    {
      tenant: dir.id,
      eventId: "bank-" + mac(reference),
      minorUnits: amount,
      invoice,
      state: "paid",
      currency: "USD",
      occurred: new Date(),
    },
    "operator-" + actor,
  );
  return { status: outcome.status };
}
export async function verifiedPayment(
  provider: PaymentProvider,
  raw: Uint8Array,
  signature: string,
) {
  const event = await provider.verify(raw, signature);
  return record(event, "verified-provider");
}
