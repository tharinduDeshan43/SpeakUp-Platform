import { subscriptionsEnabled } from "../shared/features";
import Stripe from "stripe";
import { z } from "zod";
import type { PaymentProvider } from "./providers";
import { check, Problem, origins, env } from "./base";
import type { Invoice } from "@prisma/client";

export function testClient(key: string) {
  check(
    /^sk_test_[A-Za-z0-9]{16,}$/.test(key),
    "A Stripe sandbox secret is required.",
    500,
  );
  return new Stripe(key, { maxNetworkRetries: 0, timeout: 4500 });
}
export const checkoutClient =
  subscriptionsEnabled && env.STRIPE_TEST_SECRET_KEY
    ? testClient(env.STRIPE_TEST_SECRET_KEY)
    : undefined;
type Sessions = Pick<
  Stripe["checkout"]["sessions"],
  "create" | "retrieve" | "expire"
>;
type Bill = Pick<
  Invoice,
  "tenant" | "id" | "currency" | "amount" | "checkoutId"
>;
export async function sandboxSession(
  sessions: Sessions,
  bill: Bill,
  action: "checkout" | "refresh" | "cancel",
) {
  const { tenant, id, amount, currency, checkoutId } = bill;
  check(currency === "USD" && amount > 0, "Invalid invoice total.", 409);
  const metadata = { tenant, invoice: id };
  if (env.PRIVATE_TEST_SOCKETS === "true") {
    check(
      z.hostname().safeParse(env.TEST_PREVIEW_HOST).success,
      "Configure the HTTPS preview hostname first.",
      503,
    );
  }
  const destination =
    env.PRIVATE_TEST_SOCKETS === "true"
      ? "https://" + env.TEST_PREVIEW_HOST + "/speakup-test/company"
      : origins.staff + "/";
  let session: Stripe.Checkout.Session;
  try {
    if (checkoutId) {
      session = await sessions.retrieve(checkoutId, {
        expand: ["payment_intent"],
      });
    } else {
      check(action === "checkout", "Start a test checkout first.", 409);
      session = await sessions.create(
        {
          mode: "payment",
          allowed_payment_method_types: ["card"],
          metadata,
          line_items: [
            {
              quantity: 1,
              price_data: {
                currency: "usd",
                unit_amount: amount,
                product_data: { name: "SpeakUp sandbox invoice" },
              },
            },
          ],
          payment_intent_data: { metadata },
          success_url: destination,
          cancel_url: destination,
        },
        { idempotencyKey: "speakup-test-" + id },
      );
    }
  } catch (e) {
    if (e instanceof Problem) throw e;
    throw new Problem(
      "Stripe sandbox unavailable. Check the test account and retry.",
      503,
    );
  }
  check(
    session.livemode === false &&
      /^cs_test_[a-zA-Z0-9]+$/.test(session.id) &&
      (!checkoutId || session.id === checkoutId) &&
      session.mode === "payment" &&
      session.amount_total === amount &&
      session.currency === "usd" &&
      session.metadata?.tenant === tenant &&
      session.metadata.invoice === id,
    "Sandbox session does not match this invoice.",
    409,
  );
  if (session.status === "complete") {
    const intent = session.payment_intent;
    check(
      session.payment_status === "paid" &&
        intent &&
        typeof intent !== "string" &&
        intent.livemode === false &&
        intent.status === "succeeded" &&
        intent.amount_received === amount &&
        intent.amount === amount &&
        intent.currency === "usd" &&
        intent.metadata?.tenant === tenant &&
        intent.metadata.invoice === id &&
        /^pi_[A-Za-z0-9]+$/.test(intent.id),
      "Check the sandbox payment before continuing.",
      409,
    );
    return {
      state: "paid" as const,
      id: session.id,
      eventId: "checkout-" + intent.id,
    };
  }
  if (session.status === "expired")
    return { state: "expired" as const, id: session.id };
  check(
    session.status === "open" && session.payment_status === "unpaid",
    "Unexpected checkout status.",
    409,
  );
  if (action === "cancel") {
    try {
      const ended = await sessions.expire(session.id);
      check(
        ended.id === session.id &&
          !ended.livemode &&
          ended.status === "expired",
      );
    } catch {
      throw new Problem("Refresh the Stripe payment before cancelling.", 409);
    }
    return { state: "expired" as const, id: session.id };
  }
  check(
    session.url &&
      new URL(session.url).origin === "https://checkout.stripe.com",
    "Missing Stripe sandbox address.",
    409,
  );
  return { state: "open" as const, id: session.id, url: session.url };
}

// Test realm only. Do not trust metadata from the browser or use a
// checkout success redirect as proof of settlement.
export function stripeSandbox(secret: string): PaymentProvider {
  check(
    /^whsec_[A-Za-z0-9_]{24,}$/.test(secret),
    "Invalid sandbox webhook configuration.",
    500,
  );
  return {
    async verify(raw, signature) {
      let event: Stripe.Event;
      try {
        event = Stripe.webhooks.constructEvent(
          Buffer.from(raw),
          signature,
          secret,
          300,
        );
      } catch {
        throw new Problem("Invalid payment signature.", 400);
      }
      check(
        event.livemode === false && !event.account && !event.context,
        "Test events only.",
        400,
      );
      check(
        event.type === "payment_intent.succeeded" ||
          event.type === "payment_intent.payment_failed",
        "Unsupported event.",
        400,
      );
      const intent = event.data.object;
      const paid = event.type === "payment_intent.succeeded";
      check(
        intent.object === "payment_intent" &&
          intent.livemode === false &&
          (paid
            ? intent.status === "succeeded" &&
              intent.amount_received === intent.amount
            : intent.status === "requires_payment_method"),
        "Unexpected payment state.",
        400,
      );
      const time = z.number().int().positive().parse(event.created);
      check(
        time * 1000 <= Date.now() + 300000,
        "Unexpected payment time.",
        400,
      );
      return {
        tenant: z.uuid().parse(intent.metadata.tenant),
        invoice: z.uuid().parse(intent.metadata.invoice),
        eventId: z
          .string()
          .regex(/^evt_[a-zA-Z0-9_]{1,128}$/)
          .parse(event.id),
        occurred: new Date(time * 1000),
        state: paid ? "paid" : "failed",
        minorUnits: z.number().int().positive().parse(intent.amount),
        currency: z.literal("usd").parse(intent.currency).toUpperCase(),
      };
    },
  };
}
