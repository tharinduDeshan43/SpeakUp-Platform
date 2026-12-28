vi.mock("../shared/features", () => ({ subscriptionsEnabled: true }));
import { it, expect, afterAll, vi } from "vitest";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { db, scope, token, mac, defaults } from "../api/base";
import { service } from "../api/service";
import { challenge, login } from "../api/accounts";
import { reminders } from "../api/cases";
import { verifiedPayment } from "../api/billing";
import { stripeSandbox } from "../api/stripe";
import * as stripeAdapter from "../api/stripe";
import { pushNotices } from "../api/outbox";
import Stripe from "stripe";
afterAll(() => db.$disconnect());
it("limits checkout to test sessions, authenticates amounts and settles only once", async () => {
  expect(() => stripeAdapter.testClient("sk_live_rejected")).toThrow();
  const { owner, tenant, intake } = await company();
  const { id } = await owner.call("billing", {
    action: "issue",
    plan: "Professional",
    months: 1,
    amount: 5900,
  });
  const client = stripeAdapter.testClient("sk_test_" + "x".repeat(32));
  const metadata = { tenant, invoice: id };
  const session = {
    id: "cs_test_" + randomUUID().replaceAll("-", ""),
    mode: "payment",
    amount_total: 5900,
    currency: "usd",
    status: "open",
    payment_status: "unpaid",
    metadata,
    livemode: false,
    url: "https://checkout.stripe.com/c/pay/test",
  };
  const create = vi
    .spyOn(client.checkout.sessions, "create")
    .mockResolvedValue(session as any);
  const retrieve = vi
    .spyOn(client.checkout.sessions, "retrieve")
    .mockResolvedValue(session as any);
  const adapter = vi
    .spyOn(stripeAdapter, "checkoutClient", "get")
    .mockReturnValue(client);
  try {
    await expect(
      intake.call("billing", { action: "checkout", id }),
    ).rejects.toThrow();
    await expect(
      owner.call("billing", { action: "checkout", id: randomUUID() }),
    ).rejects.toThrow();
    expect(create).not.toHaveBeenCalled();
    expect(
      (await owner.call("billing", { action: "checkout", id, amount: 1 })).url,
    ).toBe(session.url);
    expect(create.mock.calls[0][0]).toMatchObject({
      payment_intent_data: { metadata },
      line_items: [{ price_data: { unit_amount: 5900 } }],
    });
    expect(
      (await owner.call("billing", { action: "refresh", id })).status,
    ).toBe("open");
    for (const invalid of [
      { livemode: true },
      { amount_total: 1 },
      { metadata: { ...metadata, tenant: randomUUID() } },
    ]) {
      retrieve.mockResolvedValueOnce({ ...session, ...invalid } as any);
      await expect(
        owner.call("billing", { action: "refresh", id }),
      ).rejects.toThrow();
    }
    retrieve.mockResolvedValue({
      ...session,
      status: "complete",
      payment_status: "paid",
      payment_intent: {
        id: "pi_" + randomUUID().replaceAll("-", ""),
        livemode: false,
        status: "succeeded",
        currency: "usd",
        amount: 5900,
        amount_received: 5900,
        metadata,
      },
    } as any);
    expect(
      (await owner.call("billing", { action: "refresh", id })).status,
    ).toBe("paid");
    await expect(
      owner.call("billing", { action: "refresh", id }),
    ).rejects.toThrow();
    expect((await owner.call("billing", {})).status).toBe("Active");
  } finally {
    adapter.mockRestore();
    create.mockRestore();
    retrieve.mockRestore();
  }
});
it("runs database notice jobs without external SMTP or Redis", async () => {
  const { tenant, post, report } = await company();
  const { ref } = await post("report", { ...report, secret: token() });
  await pushNotices(tenant);
  const sent = await scope(tenant, (tx) =>
    tx.notice.findMany({ where: { tenant, ref } }),
  );
  expect(sent.length).toBeGreaterThan(0);
  expect(sent.every((n) => !!n.sent)).toBe(true);
  await pushNotices(tenant);
  expect(
    await scope(tenant, (tx) => tx.notice.findMany({ where: { tenant, ref } })),
  ).toEqual(sent);
});
it("validates dynamic fields on the server and preserves the submitted version on retry", async () => {
  const { owner, post, draft, report, intake } = await company();
  const fields = [
    {
      kind: "Dropdown",
      label: "Building",
      options: ["North", "South"],
      category: "Theft",
      required: true,
    },
    { kind: "Date", label: "When", options: [], category: "", required: false },
    {
      kind: "Checkbox",
      label: "Witness present",
      options: [],
      category: "",
      required: false,
    },
    {
      kind: "Text",
      label: "Other detail",
      options: [],
      category: "",
      required: false,
    },
  ];
  const publish = async (config: any) => {
    await owner.call("manage", { action: "save", step: 12, draft: config });
    await owner.call("test", { ...report, secret: token() });
    await owner.call("manage", { action: "publish" });
  };
  await publish({ ...draft, fields });
  const payload = {
    ...report,
    secret: token(),
    version: 2,
    mode: "Confidential",
    identity: "Test contact",
  };
  await expect(post("report", payload)).rejects.toThrow("required");
  for (const answers of [
    { q0: "Invalid" },
    { q0: "South", q1: "2026-02-30" },
    { q0: "North", q2: "No" },
    { q0: "South", q6: "extra" },
  ]) {
    await expect(post("report", { ...payload, answers })).rejects.toThrow();
  }
  await expect(
    post("report", {
      ...payload,
      category: "Bribery",
      answers: { q0: "North" },
    }),
  ).rejects.toThrow();
  const valid = {
    ...payload,
    answers: { q0: "North", q1: "2026-01-12", q2: "Yes", q3: "Safe note" },
  };
  const result = await post("report", valid);
  await publish(draft);
  expect(await post("report", valid)).toEqual(result);
  await expect(post("report", { ...valid, secret: token() })).rejects.toThrow(
    "updated this form",
  );
  const detail = await intake.call("case", { action: "detail", ...result });
  expect(detail.responses).toContain("Building — North");
  expect(detail.responses).toContain("Other detail — Safe note");
  expect(JSON.stringify(detail)).not.toContain(payload.identity);
});
it("verifies sandbox signatures, replays and order, prevents customer settlement and keeps reporting open", async () => {
  const { owner, intake, tenant, report, post } = await company();
  const issue = {
    action: "issue",
    plan: "Professional",
    months: 12,
    amount: 5900 * 12,
  };
  await expect(intake.call("billing", issue)).rejects.toThrow();
  await expect(
    owner.call("billing", { ...issue, amount: 1 }),
  ).rejects.toThrow();
  const { id: invoice } = await owner.call("billing", issue);
  await expect(owner.call("billing", issue)).rejects.toThrow();
  await expect(owner.call("confirm-transfer", { invoice })).rejects.toThrow();
  const secret = "whsec_" + randomUUID().replaceAll("-", "");
  const provider = stripeSandbox(secret);
  const now = Math.floor(Date.now() / 1000);
  const event = (
    paid: boolean,
    created = now,
    amount = issue.amount,
    live = false,
  ) => {
    const payload = JSON.stringify({
      object: "event",
      id: "evt_" + randomUUID().replaceAll("-", ""),
      livemode: live,
      created,
      type: paid ? "payment_intent.succeeded" : "payment_intent.payment_failed",
      data: {
        object: {
          object: "payment_intent",
          status: paid ? "succeeded" : "requires_payment_method",
          livemode: live,
          amount,
          amount_received: paid ? amount : 0,
          metadata: { tenant, invoice },
          currency: "usd",
        },
      },
    });
    const signature = Stripe.webhooks.generateTestHeaderString({
      payload,
      secret,
    });
    return (invalid = false) =>
      verifiedPayment(
        provider,
        Buffer.from(invalid ? payload + " " : payload),
        signature,
      );
  };
  await expect(event(true)(true)).rejects.toThrow();
  await expect(event(true, now, 1)()).rejects.toThrow();
  await expect(event(true, now, issue.amount, true)()).rejects.toThrow();
  const failure = event(false, now - 2);
  expect((await failure()).status).toBe("failed");
  expect((await failure()).status).toBe("duplicate");
  expect((await owner.call("billing")).plan).toBe("Starter");
  expect(
    (await post("report", { ...report, secret: token() })).ref,
  ).toBeTruthy();
  expect((await event(true, now - 10)()).status).toBe("ignored");
  const payment = event(true);
  const results = await Promise.all([payment(), payment()]);
  expect(results.map((r) => r.status).sort()).toEqual(["duplicate", "paid"]);
  expect((await event(false, now + 1)()).status).toBe("ignored");
  const state = await owner.call("billing");
  expect(state.plan).toBe("Professional");
  expect(state.status).toBe("Active");
  expect(state.invoices[0].paid).toBeTruthy();
  const next = await owner.call("billing", issue);
  await owner.call("billing", { action: "cancel", id: next.id });
  expect((await owner.call("billing")).invoices[0].state).toBe("Cancelled");
});
it("redeems anonymous codes once, never links them to answers, cleans up at close and suppresses small groups", async () => {
  const { owner, post, tenant } = await company();
  for (const type of ["Exit", "Survey"]) {
    const create = {
      action: "create",
      title: "Fiction",
      type,
      questions: ["Work"],
      minimum: 5,
      quantity: 6,
    };
    await expect(
      owner.call("campaigns", { ...create, quantity: 4 }),
    ).rejects.toThrow();
    const { id, codes } = await owner.call("campaigns", create);
    const respond = (code: string, score = 4) =>
      post("response", { id, code, scores: [score] });
    expect((await post("response", { id })).codesRequired).toBe(true);
    await expect(respond(token())).rejects.toThrow();
    await expect(respond(codes[0], 8)).rejects.toThrow();
    const race = await Promise.allSettled([
      respond(codes[0]),
      respond(codes[0]),
    ]);
    expect(race.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    if (type === "Survey") for (let i = 1; i < 5; i++) await respond(codes[i]);
    const list = async () =>
      (await owner.call("campaigns")).find((x: any) => x.id === id);
    expect((await list()).count).toBeUndefined();
    expect(JSON.stringify(await list())).not.toContain(codes[0]);
    await owner.call("campaigns", { action: "close", id });
    expect((await list()).results).toEqual(type === "Survey" ? [4] : null);
    expect(
      await scope(tenant, (tx) =>
        tx.ballot.count({ where: { tenant, campaign: id } }),
      ),
    ).toBe(0);
    await expect(respond(codes[5])).rejects.toThrow();
  }
});
async function company() {
  const slug = "review-" + randomUUID();
  const email = (name: string) => name.toLowerCase() + "@" + slug + ".invalid";
  const sign = async (name: string) => {
    const address = email(name);
    await challenge(slug, address);
    const code = (
      await readFile(
        ".local/mail/" + mac(slug + ":" + address) + ".txt",
        "utf8",
      )
    ).split("\n")[1];
    const cookie = await login(slug, address, code);
    const call = (op: string, b: any = {}) => service("staff", op, b, cookie);
    return { call, id: (await call("me")).id, tenant: cookie.split(".")[0] };
  };
  await service("staff", "register", {
    slug,
    email: email("admin"),
    name: "QA local only",
    admin: "Test Admin",
    country: "Sri Lanka",
    language: "English",
    currency: "USD",
    plan: "Starter",
    industry: "IT",
    size: 40,
    phone: "000",
    website: "",
    registration: "",
    address: "Fictional street",
    trading: "",
  });
  const owner = await sign("admin");
  const invite = async (name: string, role: string, reserve = false) => {
    await owner.call("manage", {
      action: "invite",
      name: name + " Fiction",
      aliases: name === "First" ? "First Alias,Team Supervisor" : "",
      role,
      reserve,
      email: email(name),
    });
    return sign(name);
  };
  const intake = await invite("First", "Intake");
  const board = await invite("Board", "Independent");
  const draft = { ...defaults, privacy: "QA", policy: "QA", external: "QA" };
  await owner.call("manage", { action: "save", step: 12, draft });
  const report = {
    category: "Theft",
    description: "Synthetic sample issue",
    mode: "Anonymous",
  };
  await owner.call("test", { ...report, secret: token() });
  await owner.call("manage", { action: "publish" });
  const post = (op: string, b: any) => service("portal", op, { slug, ...b });
  return {
    owner,
    intake,
    board,
    invite,
    post,
    report,
    draft,
    tenant: owner.tenant,
  };
}
it("routes a disclosed alias conflict away from intake and blocks later access", async () => {
  const { post, intake, board, report } = await company();
  const { ref } = await post("report", {
    ...report,
    secret: token(),
    involved: "The team-supervisor",
  });
  await expect(
    intake.call("case", { ref, action: "detail" }),
  ).rejects.toThrow();
  const detail = await board.call("case", { ref, action: "detail" });
  expect(detail.independent).toBe(true);
  await expect(
    board.call("case", { ref, action: "Assign", id: intake.id }),
  ).rejects.toThrow();
});
it("keeps quarantined cases sealed until two preverified unconflicted reserves accept", async () => {
  const { post, owner, invite, board, intake, report } = await company();
  const one = await invite("North", "Independent", true);
  const two = await invite("South", "Independent", true);
  const three = await invite("East", "Independent", true);
  const secret = token();
  const { ref } = await post("report", {
    ...report,
    secret,
    involved: "First Fiction and Board Fiction and East Fiction",
  });
  const late = await invite("West", "Independent", true);
  const alerts = await scope(owner.tenant, (tx) =>
    tx.notice.findMany({
      where: { tenant: owner.tenant, ref, kind: "Reserve review available" },
    }),
  );
  expect(alerts.map((n) => n.userId).sort()).toEqual([one.id, two.id].sort());
  for (const user of [one, two, three, owner, intake, board, late]) {
    const view = await user.call("me");
    expect(JSON.stringify(view)).not.toContain(ref);
    expect(JSON.stringify(view)).not.toContain(report.description);
    await expect(
      user.call("case", { ref, action: "detail" }),
    ).rejects.toThrow();
  }
  expect((await late.call("me")).recovery).toEqual([]);
  expect((await three.call("me")).recovery).toEqual([]);
  const a = (await one.call("me")).recovery[0],
    b = (await two.call("me")).recovery[0];
  expect(Object.keys(a).sort()).toEqual(["ticket", "waiting"]);
  await expect(owner.call("recovery", a)).rejects.toThrow();
  await expect(two.call("recovery", a)).rejects.toThrow();
  expect((await one.call("recovery", a)).released).toBe(false);
  await expect(one.call("recovery", a)).rejects.toThrow();
  await expect(one.call("case", { ref, action: "detail" })).rejects.toThrow();
  expect((await two.call("recovery", b)).released).toBe(true);
  await expect(two.call("recovery", b)).rejects.toThrow();
  for (const user of [one, two])
    expect(
      (await user.call("case", { ref, action: "detail" })).description,
    ).toEqual(report.description);
  expect((await post("mail", { ref, secret })).description).toEqual(
    report.description,
  );
  for (const user of [three, owner, intake, board, late])
    await expect(
      user.call("case", { ref, action: "detail" }),
    ).rejects.toThrow();
  const other = await post("report", {
    ...report,
    secret: token(),
    independent: true,
  });
  await expect(
    two.call("case", { ...other, action: "detail" }),
  ).rejects.toThrow();
  expect(
    (await board.call("case", { ...other, action: "detail" })).description,
  ).toBe(report.description);
});
it("tracks actions through late review, two-person hold release, final feedback and reopening", async () => {
  const { post, intake, board, tenant, report } = await company();
  const secret = token();
  const { ref } = await post("report", { ...report, secret });
  const act = (action: string, b: any = {}, by = intake) =>
    by.call("case", { action, ref, ...b });
  const move = (stage: string, by = intake) =>
    act(
      "Transition",
      { stage, text: "Fictional " + stage, outcome: "Inconclusive" },
      by,
    );
  await move("Initial Review");
  await move("Triage");
  await act("Assign", { id: intake.id });
  await move("Assigned");
  await move("Under Investigation");
  await move("Decision Review");
  await expect(move("Resolved")).rejects.toThrow();
  await act("Request review", { id: board.id });
  await expect(move("Under Investigation")).rejects.toThrow();
  await expect(
    act("Transition", { stage: "Under Investigation" }, board),
  ).rejects.toThrow();
  await act(
    "Transition",
    { stage: "Under Investigation", text: "Private reason for changes" },
    board,
  );
  const returned = await act("detail");
  expect(returned.outcome).toBeNull();
  expect(
    returned.entries.some((e: any) => e.kind === "Changes requested"),
  ).toBe(true);
  expect(JSON.stringify(await post("mail", { ref, secret }))).not.toContain(
    "Private reason for changes",
  );
  await move("Decision Review");
  await act("Hold");
  await act("Release hold", { text: "first reason" });
  await expect(act("Release hold", { text: "again" })).rejects.toThrow();
  expect((await act("detail")).hold).toBe(true);
  await act("Release hold", { text: "second reason" }, board);
  expect((await act("detail")).hold).toBe(false);
  await move("Resolved", board);
  await act("Record", {
    kind: "Corrective action",
    text: "Private change",
    id: board.id,
    due: "2025-01-01",
  });
  await expect(move("Closed")).rejects.toThrow("actions");
  for (let i = 0; i < 2; i++)
    await scope(tenant, (tx) =>
      reminders(tx, tenant, new Date(Date.now() + 366 * 86400000)),
    );
  const notices = (await board.call("me")).notices.map((x: any) => x.kind);
  expect(notices.filter((n: string) => n === "Action overdue")).toHaveLength(1);
  expect(notices.filter((n: string) => n === "Overdue")).toHaveLength(1);
  const entry = (await act("detail")).entries.find(
    (e: any) => e.kind === "Corrective action",
  );
  await act("Complete", { id: entry.id }, board);
  await move("Closed");
  const messages = JSON.stringify(
    (await post("mail", { ref, secret })).messages,
  );
  expect(messages).toContain("Fictional Closed");
  expect(messages).not.toMatch(/Private change|first reason|second reason/);
  await move("Reopened");
  expect((await act("detail")).stage).toBe("Reopened");
});
