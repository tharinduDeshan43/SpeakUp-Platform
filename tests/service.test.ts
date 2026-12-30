vi.mock("../shared/features", () => ({ subscriptionsEnabled: true }));
import { it, expect, afterAll, vi } from "vitest";
import { service } from "../api/service";
import { db, scope, defaults, token, mac } from "../api/base";
import { readFile } from "node:fs/promises";
import { validate } from "../api/evidence";
import { reminders } from "../api/cases";
import jsQR from "jsqr";
import { PNG } from "pngjs";
afterAll(() => db.$disconnect());
const id =
  "qa-" +
  token()
    .toLowerCase()
    .replace(/[^a-z]/g, "x");
const staff = (op: string, b: any = {}, cookie = "") =>
  service("staff", op, b, cookie);
const post = (op: string, b: any) => service("portal", op, { slug: id, ...b });
async function signin(slug: string, email: string) {
  await staff("challenge", { slug, email });
  const code = (
    await readFile(
      ".local/mail/" + mac(slug + ":" + email.toLowerCase()) + ".txt",
      "utf8",
    )
  )
    .trim()
    .split("\n")[1];
  let session = "";
  await service(
    "staff",
    "login",
    { slug, email, code },
    "",
    (s) => (session = s),
  );
  await expect(staff("login", { slug, email, code })).rejects.toThrow(
    "Sign-in failed",
  );
  return (op: string, b: any = {}) => staff(op, b, session);
}
it("registers, publishes, routes, investigates, closes, reopens, exports and revokes", async () => {
  const email = "owner@fiction.invalid";
  await staff("register", {
    slug: id,
    email,
    name: "QA Inc",
    admin: "Owner QA",
    country: "ADGM",
    language: "English",
    currency: "USD",
    plan: "Starter",
    industry: "IT",
    size: 55,
    phone: "000",
    website: "",
    registration: "",
    address: "Test",
    trading: "",
  });
  const owner = await signin(id, email);
  const draft = {
    ...defaults,
    policy: "test",
    external: "test",
    privacy: "test",
  };
  await owner("manage", { action: "save", draft, step: 11 });
  expect((await owner("me")).workspace.step).toBe(11);
  await expect(owner("manage", { action: "publish" })).rejects.toThrow(
    "independent",
  );
  await expect(post("site", {})).rejects.toThrow("unavailable");
  await expect(
    owner("test", {
      secret: token(),
      category: "Theft",
      mode: "Anonymous",
      description: "Fictional unroutable test",
    }),
  ).rejects.toThrow("No eligible officer");
  expect((await owner("me")).workspace.tested).toBe(false);
  async function invite(name: string, role: string, identity = false) {
    const email = name.split(" ")[0] + "@fiction.invalid";
    await owner("manage", { action: "invite", name, role, email, identity });
    return signin(id, email);
  }
  const intake = await invite("Alice Fiction", "Intake", true);
  const board = await invite("Bob Fiction", "Independent");
  await expect(owner("manage", { action: "publish" })).rejects.toThrow(
    "test report",
  );
  await owner("manage", {
    action: "save",
    draft: { ...draft, privacy: " " },
    step: 13,
  });
  await expect(owner("manage", { action: "publish" })).rejects.toThrow(
    "Privacy notice",
  );
  await owner("manage", { action: "save", draft, step: 12 });
  const inv = await invite("Chris Fiction", "Investigator");
  const survey = await invite("Dara Fiction", "Survey");
  const report = {
    secret: token(),
    category: "Theft",
    mode: "Anonymous",
    description: "A fictional concern.",
  };
  await owner("test", report);
  await owner("manage", { action: "publish" });
  expect((await owner("readiness", { export: true })).history).toHaveLength(1);
  await expect(intake("readiness", { export: true })).rejects.toThrow();
  expect((await post("site", {})).name).toBe("QA Inc");
  const qr = await owner("qr"),
    png = PNG.sync.read(Buffer.from(qr.image.split(",")[1], "base64"));
  expect(
    jsQR(new Uint8ClampedArray(png.data), png.width, png.height)?.data,
  ).toBe(qr.url);
  const secret = token();
  const refs = await Promise.all(
    Array.from({ length: 6 }, () => post("report", { ...report, secret })),
  );
  expect(new Set(refs.map((x) => x.ref)).size).toBe(1);
  const ref = refs[0].ref;
  expect((await intake("me")).cases).toHaveLength(1);
  expect((await intake("me")).tests).toHaveLength(1);
  const handle = (action: string, b: any = {}, caller = intake) =>
    caller("case", { ref, action, ...b });
  for (const u of [inv, owner, survey, board])
    await expect(handle("detail", {}, u)).rejects.toThrow();
  await expect(post("mail", { ref, secret: token() })).rejects.toThrow();
  await expect(
    post("mail", { ref, secret, action: "upload", base64: "Zm9v" }),
  ).rejects.toThrow();
  const transition = (stage: string, caller = intake) =>
    handle(
      "Transition",
      { stage, outcome: "Inconclusive", text: "Outcome" },
      caller,
    );
  await transition("Initial Review");
  await transition("Triage");
  const user = (await inv("me")).id;
  await handle("Assign", { id: user });
  await transition("Assigned");
  await transition("Under Investigation", inv);
  await handle("Record", {
    kind: "Task",
    id: user,
    due: "2030-01-01",
    text: "Do work",
  });
  await expect(transition("Decision Review", inv)).rejects.toThrow("tasks");
  await handle(
    "Complete",
    {
      id: (await handle("detail")).entries.find((e: any) => e.kind === "Task")
        .id,
    },
    inv,
  );
  await handle("Record", { kind: "Internal note", text: "NEVER PUBLIC" });
  await handle("Record", { kind: "Message", text: "A question?" });
  const box = await post("mail", {
    ref,
    secret,
    action: "Reply",
    text: "A reply.",
  });
  expect(JSON.stringify(box)).not.toContain("NEVER PUBLIC");
  expect(box.messages.map((a: any) => a.text)).toContain("A question?");
  const cursor = { count: box.messages.length, last: box.messages.at(-1).id };
  const poll = { ref, secret, tag: box.chatTag, cursor };
  const assignedChat = {
    ref,
    tag: (await handle("detail", {}, inv)).chatTag,
    cursor,
  };
  const intakeChat = { ref, tag: (await handle("detail")).chatTag, cursor };
  expect(typeof poll.tag).toBe("string");
  await expect(post("chat", { ...poll, secret: token() })).rejects.toThrow();
  await expect(post("chat", { ...poll, form: "wrong-form" })).rejects.toThrow();
  await expect(
    post("chat", { ...poll, ref: "SU-000000000000" }),
  ).rejects.toThrow();
  for (const denied of [owner, board, survey])
    await expect(denied("chat", assignedChat)).rejects.toThrow();
  await handle("Record", { kind: "Internal note", text: "NEVER IN CHAT" });
  expect(
    (
      await post("chat", {
        ...poll,
        action: "Retaliation",
        text: "ignore write",
      })
    ).messages,
  ).toEqual([]);
  await handle("Record", { kind: "Message", text: "Confirmed?" }, inv);
  const delta = await post("chat", poll);
  expect(delta.messages).toHaveLength(1);
  expect(delta.messages[0].text).toBe("Confirmed?");
  expect(Object.keys(delta.messages[0]).sort()).toEqual([
    "created",
    "id",
    "kind",
    "text",
  ]);
  expect((await inv("chat", assignedChat)).messages).toEqual(delta.messages);
  expect((await intake("chat", intakeChat)).messages).toEqual(delta.messages);
  const reset = await post("chat", {
    ...poll,
    cursor: { count: 100, last: "stale" },
  });
  expect(reset.reset).toBe(true);
  expect(JSON.stringify(reset)).not.toContain("NEVER");
  expect(reset.messages).toHaveLength(cursor.count + 1);
  await transition("Decision Review", inv);
  await transition("Resolved");
  await transition("Closed");
  await transition("Reopened");
  await transition("Initial Review");
  await transition("Triage");
  await transition("Assigned");
  await transition("Under Investigation", inv);
  await transition("Decision Review", inv);
  await handle("Hold");
  expect((await handle("Export")).hold).toBe(true);
  expect(await intake("register-export")).toHaveLength(1);
  await expect(inv("register-export")).rejects.toThrow();
  await handle("Schedule", { days: 30 });
  const tenant = (await db.directory.findUniqueOrThrow({ where: { slug: id } }))
    .id;
  await scope(tenant, (tx) =>
    reminders(tx, tenant, new Date(Date.now() + 40 * 86400000)),
  );
  expect((await post("mail", { ref, secret })).messages.at(-1).kind).toBe(
    "Check-in",
  );
  await handle("Escalate");
  await expect(intake("chat", intakeChat)).rejects.toThrow();
  await expect(inv("chat", assignedChat)).rejects.toThrow();
  const independentChat = {
    ref,
    tag: (await handle("detail", {}, board)).chatTag,
    cursor,
  };
  expect(
    (await board("chat", independentChat)).messages.length,
  ).toBeGreaterThan(0);
  expect((await handle("detail", {}, board)).stage).toBe("Under Investigation");
  await post("mail", {
    ref,
    secret,
    action: "Retaliation",
    text: "New concern",
  });
  await expect(handle("detail")).rejects.toThrow();
  expect((await handle("detail", {}, board)).independent).toBe(true);
  const conflict = await post("report", {
    ...report,
    secret: token(),
    involved: "Alice Fiction",
  });
  await expect(handle("detail", conflict)).rejects.toThrow();
  expect((await board("me")).cases).toHaveLength(2);
  const named = await post("report", {
    ...report,
    secret: token(),
    mode: "Confidential",
    identity: "Synthetic name",
  });
  expect(JSON.stringify(await handle("detail", named))).not.toContain(
    "Synthetic name",
  );
  expect((await handle("identity", named)).identity).toBe("Synthetic name");
  await handle("Assign", { ...named, id: user });
  await expect(handle("identity", named, inv)).rejects.toThrow();
  await handle("Assign", { ...named, id: (await intake("me")).id });
  await expect(handle("detail", named, inv)).rejects.toThrow();
  const delayed = await post("report", {
    ...report,
    secret: token(),
    involved: "Late Fiction",
  });
  const late = await invite("Late Fiction", "Investigator");
  await expect(
    handle("Assign", { ...delayed, id: (await late("me")).id }),
  ).rejects.toThrow("cannot be assigned");
  await owner("manage", { action: "revoke", id: user });
  await expect(inv("me")).rejects.toThrow();
  for (const type of ["Survey", "Exit"]) {
    const c = await survey("campaigns", {
      action: "create",
      type,
      minimum: 5,
      title: "Test",
      questions: ["Culture"],
    });
    for (let i = 0; i < (type === "Exit" ? 1 : 5); i++)
      await post("response", { id: c.id, scores: [4] });
    expect((await survey("campaigns"))[0].results).toBeNull();
    await survey("campaigns", { action: "close", id: c.id });
    const result = (await survey("campaigns"))[0];
    expect(result.results).toEqual(type === "Exit" ? null : [4]);
    await expect(post("response", { id: c.id, scores: [2] })).rejects.toThrow();
  }
  const reviewer = await invite("Erin Fiction", "Compliance");
  const declaration = await owner("ethics", {
    action: "declare",
    kind: "Gift",
    amount: 5,
    currency: "USD",
    party: "Synthetic",
    detail: "Thank you",
  });
  await reviewer("ethics", {
    action: "decide",
    id: declaration.id,
    status: "Declined",
    reason: "Return",
  });
  expect((await owner("ethics")).regs[0].status).toBe("Declined");
  await owner("ethics", {
    action: "draft",
    kind: "Training",
    title: "Demo",
    content: "Test",
    question: "Test?",
    correct: true,
  });
  const material = (await reviewer("ethics")).materials[0];
  await reviewer("ethics", { action: "approve", id: material.id });
  await owner("ethics", { action: "complete", id: material.id, answer: true });
  expect((await owner("ethics")).materials[0].completed).toBe(true);
  await owner("billing", { action: "change", plan: "Professional" });
  expect((await owner("billing")).plan).toBe("Professional");
  await owner("logout");
  await expect(owner("me")).rejects.toThrow();
});
it("rejects unsupported or oversized files", () => {
  expect(() => validate(Buffer.from("MZ"))).toThrow();
  expect(() => validate(Buffer.alloc(5242881))).toThrow();
});
