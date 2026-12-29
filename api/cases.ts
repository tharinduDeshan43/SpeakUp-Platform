import { z } from "zod";
import type { Member, Incident } from "@prisma/client";
import {
  Tx,
  check,
  settings,
  seal,
  read,
  mac,
  same,
  str,
  audit,
  deadlines,
  notify,
  handler,
  person,
} from "./base";
import { formKey, formState, updateForm } from "./forms";
import { evidence } from "./evidence";
import { tracked } from "../shared/actions";
const secret = z.string().regex(/^[A-Za-z0-9_-]{32}$/);
const refSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^SU-[A-F0-9]{12}$/);
const report = z.object({
  secret,
  form: z.string().optional(),
  version: z.number().int().positive().optional(),
  answers: z
    .record(z.string().regex(/^q(?:[0-9]|1[0-4])$/), str(1000))
    .default({}),
  mode: z.enum(["Anonymous", "Confidential", "Identified"]),
  category: str(100),
  description: str(20000),
  identity: z.string().trim().max(500).default(""),
  extra: z.string().max(2000).default(""),
  involved: z.string().max(1000).default(""),
  independent: z.boolean().default(false),
  meeting: z.boolean().default(false),
  third: z.boolean().default(false),
});
const byRef = (tenant: string, ref: string) => ({
  tenant_ref: { tenant, ref },
});
const roster = async (tx: Tx, tenant: string) =>
  (await tx.member.findMany({ where: { tenant } })).filter(handler);
const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
export const implicated = (m: Member, text: string) =>
  [m.name, m.email, ...(m.aliases || "").split(",")].some(
    (x) => norm(x) && (" " + norm(text) + " ").includes(" " + norm(x) + " "),
  );
async function implicatedLater(tx: Tx, c: Incident, m: Member) {
  const context = c.tenant + c.ref;
  const original = JSON.parse(read(context, c.content));
  if (implicated(m, Object.values(original).join(" "))) return true;
  const messages = await tx.entry.findMany({
    where: {
      tenant: c.tenant,
      ref: c.ref,
      userId: null,
      kind: {
        in: ["Reply", "Retaliation", "Meeting request", "Additional concern"],
      },
    },
    select: { text: true },
  });
  return messages.some((x) => implicated(m, read(context, x.text)));
}
async function grant(tx: Tx, m: Member, ref: string, reason: string) {
  const data = { tenant: m.tenant, ref, userId: m.id };
  const a = await tx.access.upsert({
    where: { tenant_ref_userId: data },
    create: data,
    update: {},
  });
  check(!a.excluded, "This person is excluded.", 409);
  await notify(tx, m, reason, ref);
}
async function independent(tx: Tx, tenant: string, ref: string, actor: string) {
  const where = { tenant, ref };
  const people = (await roster(tx, tenant)).filter(
    (m) => m.role === "Independent" && !m.reserve,
  );
  const bans = await tx.access.findMany({
    where: { ...where, excluded: true },
  });
  const incident = await tx.incident.findUniqueOrThrow({
    where: byRef(tenant, ref),
  });
  const safe: Member[] = [];
  for (const m of people) {
    if (bans.some((a) => a.userId === m.id)) continue;
    if (await implicatedLater(tx, incident, m)) {
      const match = { tenant, ref, userId: m.id };
      await tx.access.upsert({
        where: { tenant_ref_userId: match },
        create: { ...match, excluded: true },
        update: { excluded: true },
      });
    } else safe.push(m);
  }
  await tx.access.updateMany({
    where: { ...where, userId: { notIn: safe.map((m) => m.id) } },
    data: { excluded: true },
  });
  for (const m of safe) await grant(tx, m, ref, "Independent review");
  if (safe.length) await transferOpen(tx, tenant, ref, safe[0].id);
  await tx.incident.update({
    where: byRef(tenant, ref),
    data: {
      independent: true,
      quarantined: safe.length === 0,
      recoveryBy: null,
      holdReleaseBy: null,
      owner: safe[0]?.id ?? null,
      decisionBy: null,
      ...(incident.stage === "Decision Review"
        ? { stage: "Under Investigation", outcome: null }
        : {}),
    },
  });
  if (!safe.length) await alertReserves(tx, tenant, ref);
  await audit(
    tx,
    tenant,
    actor,
    safe.length ? "Independent review" : "Quarantined",
    ref,
  );
}
async function transferOpen(
  tx: Tx,
  tenant: string,
  ref: string,
  userId: string,
) {
  await tx.entry.updateMany({
    where: { tenant, ref, kind: { in: tracked }, done: false },
    data: { userId },
  });
}

export const reserveAlert = "Reserve review available";
export async function eligibleReserves(
  tx: Tx,
  c: Incident,
  rosterMembers?: Member[],
) {
  if (!c.independent || !c.quarantined || c.test) return [];
  const { tenant, ref } = c;
  const grants = await tx.access.findMany({ where: { tenant, ref } });
  if (grants.some((g) => !g.excluded)) return [];
  const eligible: Member[] = [];
  for (const u of rosterMembers || (await roster(tx, tenant))) {
    if (
      u.reserve &&
      u.role === "Independent" &&
      !u.identity &&
      u.reserveSince &&
      u.reserveSince < c.submitted &&
      !grants.some((g) => g.userId === u.id) &&
      !(await implicatedLater(tx, c, u))
    )
      eligible.push(u);
  }
  return eligible;
}
async function alertReserves(tx: Tx, tenant: string, ref: string) {
  const incident = await tx.incident.findUniqueOrThrow({
    where: byRef(tenant, ref),
  });
  const candidates = await eligibleReserves(tx, incident);
  if (candidates.length < 2) {
    await audit(
      tx,
      tenant,
      "system",
      "Insufficient eligible independent reserves",
      ref,
    );
    return;
  }
  for (const reviewer of candidates)
    await notify(
      tx,
      reviewer,
      reserveAlert,
      ref,
      "reserve:" + ref + ":" + reviewer.id,
    );
}
// Reserves see only a member-specific opaque ticket until two eligible
// people consent. A change in eligibility invalidates a prior sign-off.
export async function recovery(tx: Tx, m: Member, ticket?: string) {
  check(
    handler(m) &&
      m.reserve &&
      m.role === "Independent" &&
      m.reserveSince &&
      !m.identity,
  );
  const { tenant } = m;
  const items = await tx.incident.findMany({
    where: {
      tenant,
      quarantined: true,
      test: false,
      independent: true,
      submitted: { gt: m.reserveSince },
    },
  });
  const tickets: { ticket: string; waiting: boolean }[] = [];
  const reserves = (await roster(tx, tenant)).filter(
    (u) => u.role === "Independent" && u.reserve && !u.identity,
  );
  for (const c of items) {
    const ref = c.ref;
    const id = mac(["recover", tenant, ref, m.id].join(":"));
    if (ticket && ticket !== id) continue;
    const eligible = await eligibleReserves(tx, c, reserves);
    if (eligible.length < 2 || !eligible.some((u) => u.id === m.id)) continue;
    const prior = eligible.find((u) => u.id === c.recoveryBy);
    if (!ticket) {
      tickets.push({ ticket: id, waiting: prior?.id === m.id });
      continue;
    }
    check(prior?.id !== m.id, "A second eligible reserve must approve.", 409);
    const where = byRef(tenant, ref);
    if (!prior) {
      await tx.incident.update({ where, data: { recoveryBy: m.id } });
      await audit(tx, tenant, m.id, "Reserve offered independent review", ref);
      return { released: false };
    }
    for (const reviewer of [prior, m])
      await grant(tx, reviewer, ref, "Independent review");
    await transferOpen(tx, tenant, ref, prior.id);
    await tx.incident.update({
      where,
      data: {
        quarantined: false,
        recoveryBy: null,
        owner: prior.id,
        decisionBy: null,
        holdReleaseBy: null,
      },
    });
    await audit(tx, tenant, m.id, "Reserve release with " + prior.id, ref);
    return { released: true };
  }
  check(!ticket, "Review no longer available.", 404);
  return tickets;
}
export async function exclude(
  tx: Tx,
  tenant: string,
  ref: string,
  target: Member,
  actor: string,
) {
  const data = { tenant, ref, userId: target.id, excluded: true };
  await tx.access.upsert({
    where: { tenant_ref_userId: { tenant, ref, userId: target.id } },
    create: data,
    update: { excluded: true },
  });
  await audit(tx, tenant, actor, "Conflict exclusion " + target.id, ref);
  await independent(tx, tenant, ref, actor);
}
export async function submit(tx: Tx, tenant: string, b: unknown, test = false) {
  const {
    secret: key,
    identity,
    mode,
    category,
    answers,
    form: requestedForm,
    version,
    ...core
  } = report.parse(b);
  check(
    mode === "Anonymous" ? !identity : !!identity,
    "Check your reporting mode and contact details.",
    400,
  );
  const ref =
    "SU-" +
    mac("reference:" + tenant + key)
      .slice(0, 12)
      .toUpperCase();
  const ctx = tenant + ref,
    digest = mac("mailbox:" + ctx + key);
  const prev = await tx.incident.findUnique({ where: byRef(tenant, ref) });
  const form = formKey(requestedForm);
  const w = await formState(
    tx,
    await tx.workspace.findUniqueOrThrow({ where: { tenant } }),
    form,
  );
  check(
    !prev || prev.form === form,
    "Submission already received. Open your mailbox.",
    409,
  );
  check(test || w.published, "Reporting website unavailable.", 404);
  const previousConfig =
    prev && !test && !prev.test && w.version !== prev.revision
      ? (
          await tx.revision.findUniqueOrThrow({
            where: {
              tenant_form_version: { tenant, form, version: prev.revision },
            },
          })
        ).config
      : null;
  const c = settings.parse(test ? w.draft : (previousConfig ?? w.published));
  if (!prev && !test && (version !== undefined || c.fields.length))
    check(
      version === w.version,
      "The company updated this form. Reload it and review the latest questions.",
      409,
    );
  const extraAnswers: string[] = [];
  for (const [index, field] of c.fields.entries()) {
    const k = "q" + index;
    if (field.category && field.category !== category) continue;
    const value = answers[k];
    check(
      value || mode === "Anonymous" || !field.required,
      "Answer all required questions.",
      400,
    );
    if (!value) continue;
    if (field.kind === "Date") z.iso.date().parse(value);
    if (field.kind === "Checkbox")
      check(value === "Yes", "Invalid checkbox.", 400);
    if (field.kind === "Dropdown")
      check(field.options.includes(value), "Invalid choice.", 400);
    extraAnswers.push(field.label + " — " + value);
  }
  check(
    extraAnswers.length === Object.keys(answers).length,
    "Check the questions for this category.",
    400,
  );
  const payload = {
    ...core,
    ...(extraAnswers.length ? { responses: extraAnswers.join("\n") } : {}),
  };
  if (prev) {
    check(
      same(digest, prev.digest) &&
        (!identity ||
          read(
            "identity" + ctx,
            (await tx.vault.findUniqueOrThrow({ where: byRef(tenant, ref) }))
              .identity,
          ) === identity) &&
        prev.test === test &&
        prev.mode === mode &&
        prev.category === category &&
        read(ctx, prev.content) === JSON.stringify(payload),
      "Submission already received. Open your mailbox.",
      409,
    );
    return { ref };
  }
  check(
    c.categories.includes(category),
    "That category has changed. Reload the form.",
    400,
  );
  const handlers = await roster(tx, tenant);
  const conflicts = handlers.filter((m) =>
    implicated(m, Object.values(payload).join(" ")),
  );
  const special =
    payload.independent ||
    category === "Retaliation" ||
    c.independent.includes(category) ||
    conflicts.length > 0;
  let recipients = handlers.filter(
    (m) =>
      !m.reserve &&
      m.role === (special ? "Independent" : "Intake") &&
      !conflicts.includes(m),
  );
  const escalated = special || !recipients.length;
  if (!recipients.length && !special)
    recipients = handlers.filter((m) => m.role === "Independent" && !m.reserve);
  if (test) {
    check(
      recipients.length,
      "No eligible officer can receive this test. Check the verified team and any conflicts, then retry.",
      409,
    );
  }
  const submitted = new Date();
  await tx.incident.create({
    data: {
      tenant,
      ref,
      digest,
      category,
      mode,
      test,
      independent: escalated,
      quarantined: !recipients.length,
      content: seal(ctx, JSON.stringify(payload)),
      submitted,
      form,
      revision: test ? 0 : w.version,
      ...deadlines(submitted, c),
    },
  });
  if (identity)
    await tx.vault.create({
      data: { tenant, ref, identity: seal("identity" + ctx, identity) },
    });
  for (const m of conflicts)
    await tx.access.create({
      data: { tenant, ref, userId: m.id, excluded: true },
    });
  if (!recipients.length) await alertReserves(tx, tenant, ref);
  for (const m of recipients)
    await grant(tx, m, ref, escalated ? "Independent review" : "Case received");
  await audit(
    tx,
    tenant,
    "reporter",
    !recipients.length
      ? "Quarantined"
      : escalated
        ? "Independent intake"
        : "Received",
    ref,
  );
  if (test) await updateForm(tx, tenant, form, { tested: true });
  return { ref };
}
const add = async (
  tx: Tx,
  c: Incident,
  kind: string,
  text: string,
  userId?: string,
  due?: Date,
) =>
  tx.entry.create({
    data: {
      tenant: c.tenant,
      ref: c.ref,
      kind,
      text: seal(c.tenant + c.ref, str(10000).parse(text)),
      userId,
      due,
    },
  });
export async function mailbox(tx: Tx, tenant: string, b: any) {
  const denied = "Unable to open mailbox. Check your reference and access key.";
  const ref = refSchema.safeParse(b.ref).data,
    key = secret.safeParse(b.secret).data;
  check(ref && key, denied, 401);
  const where = byRef(tenant, ref),
    c = await tx.incident.findUnique({ where });
  check(
    c &&
      c.form === formKey(b.form) &&
      !c.test &&
      same(mac("mailbox:" + tenant + ref + key), c.digest),
    denied,
    401,
  );
  const { action } = b;
  if (action === "upload") return evidence(tx, c, b);
  if (action === "optout") {
    await tx.incident.update({
      where,
      data: { optedOut: true, followUp: null },
    });
    await audit(tx, tenant, "reporter", "Opted out", ref);
  } else if (action) {
    const kind = z
      .enum(["Reply", "Retaliation", "Meeting request", "Additional concern"])
      .parse(action);
    const text = str(10000).parse(b.text);
    const people = await roster(tx, tenant);
    const conflicts = people.filter((m) => implicated(m, text));
    for (const target of conflicts)
      await tx.access.upsert({
        where: { tenant_ref_userId: { tenant, ref, userId: target.id } },
        create: { tenant, ref, userId: target.id, excluded: true },
        update: { excluded: true },
      });
    if (kind === "Retaliation" || conflicts.length) {
      await independent(tx, tenant, ref, "reporter");
      await tx.incident.update({
        where,
        data: {
          stage: "Reopened",
          resolution: null,
          outcome: null,
          decisionBy: null,
        },
      });
    } else {
      const access = await tx.access.findMany({
        where: { tenant, ref, excluded: false },
      });
      for (const m of people.filter((m) =>
        access.some((a) => a.userId === m.id),
      ))
        await notify(tx, m, "Reporter reply", ref);
    }
    await add(tx, c, kind, text);
    await audit(tx, tenant, "reporter", kind, ref);
  }
  const fresh = await tx.incident.findUniqueOrThrow({ where });
  const messages = await tx.entry.findMany({
    where: {
      tenant,
      ref,
      kind: {
        in: [
          "Reply",
          "Retaliation",
          "Meeting request",
          "Additional concern",
          "Message",
          "Acknowledgement",
          "Feedback",
          "Check-in",
        ],
      },
    },
    orderBy: { created: "asc" },
  });
  return {
    ref,
    category: c.category,
    stage: fresh.stage,
    description: JSON.parse(read(tenant + ref, c.content)).description,
    optedOut: fresh.optedOut,
    files: await tx.evidence.findMany({
      where: { tenant, ref, source: "reporter" },
      select: {
        id: true,
        created: true,
        size: true,
        mime: true,
        source: true,
        scanState: true,
      },
      orderBy: { created: "desc" },
    }),
    messages: messages.map((x) => ({
      kind: x.kind,
      text: read(tenant + ref, x.text),
      created: x.created,
    })),
  };
}
export async function visible(tx: Tx, m: Member, test = false) {
  check(handler(m));
  const tenant = m.tenant;
  const grants = await tx.access.findMany({
    where: { tenant, userId: m.id, excluded: false },
  });
  return tx.incident.findMany({
    where: {
      tenant,
      ref: { in: grants.map((a) => a.ref) },
      test,
      quarantined: false,
    },
    select: {
      ref: true,
      form: true,
      category: true,
      severity: true,
      stage: true,
      submitted: true,
      ackDue: true,
      feedbackDue: true,
      acknowledged: true,
      resolution: true,
      mode: true,
      outcome: true,
      owner: true,
      independent: true,
    },
    orderBy: { submitted: "desc" },
  });
}
export const steps: Record<string, string[]> = {
  Received: ["Initial Review"],
  "Initial Review": ["Triage"],
  Triage: ["Assigned"],
  Assigned: ["Under Investigation"],
  "Under Investigation": ["Awaiting Information", "Decision Review"],
  "Awaiting Information": ["Under Investigation"],
  "Decision Review": ["Resolved", "Under Investigation"],
  Resolved: ["Closed"],
  Closed: ["Reopened"],
  Reopened: ["Initial Review"],
};
export async function handle(tx: Tx, m: Member, b: any) {
  check(handler(m));
  const tenant = m.tenant,
    ref = refSchema.parse(b.ref),
    ctx = tenant + ref;
  const access = await tx.access.findUnique({
    where: { tenant_ref_userId: { tenant, ref, userId: m.id } },
  });
  check(access && !access.excluded, "Case unavailable.", 404);
  const where = byRef(tenant, ref),
    c = await tx.incident.findUniqueOrThrow({ where });
  const data = { tenant, ref };
  check(!c.quarantined, "Case unavailable.", 404);
  const granted = (
    await tx.access.findMany({ where: { ...data, excluded: false } })
  ).map((g) => g.userId);
  const banned = await tx.access.findMany({
    where: { ...data, excluded: true },
  });
  const people = (await roster(tx, tenant)).filter(
    (u) =>
      (!u.reserve || granted.includes(u.id)) &&
      !banned.some((a) => a.userId === u.id),
  );
  const allowed = people.filter(
    (u) => !c.independent || u.role === "Independent",
  );
  const senior = ["Intake", "Independent"].includes(m.role);
  const action = z
    .enum([
      "detail",
      "identity",
      "upload",
      "download",
      "Recuse",
      "Exclude",
      "Assign",
      "Escalate",
      "Severity",
      "Hold",
      "Release hold",
      "Request review",
      "Schedule",
      "Complete",
      "Transition",
      "Record",
      "Export",
    ])
    .parse(b.action);
  if (action === "detail" || action === "Export") {
    if (action === "Export") check(senior);
    await audit(tx, tenant, m.id, action, ref);
    const entries = await tx.entry.findMany({
      where: data,
      orderBy: { created: "asc" },
    });
    const { digest, content, ...fields } = c;
    const files = await tx.evidence.findMany({
      where: data,
      orderBy: { created: "desc" },
      select: {
        id: true,
        checksum: true,
        source: true,
        scanState: true,
        checkedAt: true,
        size: true,
        mime: true,
        created: true,
      },
    });
    const events = await tx.event.findMany({
      where: data,
      orderBy: { seq: "asc" },
    });
    return {
      ...JSON.parse(read(ctx, content)),
      ...fields,
      files,
      events,
      people: allowed.map(person),
      participants: allowed.filter((u) => granted.includes(u.id)).map(person),
      senior,
      canIdentify: m.identity && c.mode !== "Anonymous",
      entries: entries.map((e) => ({ ...e, text: read(ctx, e.text) })),
      next: steps[c.stage],
    };
  }
  if (action === "identity") {
    check(m.identity && c.mode !== "Anonymous");
    const v = await tx.vault.findUniqueOrThrow({ where });
    await audit(tx, tenant, m.id, "Identity viewed", ref);
    return { identity: read("identity" + ctx, v.identity) };
  }
  if (action === "upload" || action === "download")
    return evidence(tx, c, b, m);
  if (action === "Recuse" || action === "Exclude") {
    const target = action === "Recuse" ? m : people.find((u) => u.id === b.id);
    check(target && (action === "Recuse" || senior));
    await exclude(tx, tenant, ref, target, m.id);
    return { removed: true };
  }
  if (action === "Escalate") {
    await independent(tx, tenant, ref, m.id);
    return { removed: true };
  }
  if (action === "Assign") {
    check(senior);
    const target = allowed.find((u) => u.id === b.id);
    check(target, "Choose an eligible assignee.", 400);
    check(
      !(await implicatedLater(tx, c, target)),
      "This recipient cannot be assigned.",
      409,
    );
    if (c.owner && c.owner !== target.id) {
      const prior = await tx.member.findUnique({
        where: { tenant_id: { tenant, id: c.owner } },
      });
      if (prior && ["Investigator", "External"].includes(prior.role)) {
        await tx.access.deleteMany({
          where: { tenant, ref, userId: prior.id, excluded: false },
        });
        await tx.entry.updateMany({
          where: {
            tenant,
            ref,
            userId: prior.id,
            kind: { in: tracked },
            done: false,
          },
          data: { userId: target.id },
        });
        await audit(tx, tenant, m.id, "Handover from " + prior.id, ref);
      }
    }
    await grant(tx, target, ref, "Case assigned");
    await tx.incident.update({ where, data: { owner: target.id } });
  } else if (action === "Request review") {
    check(senior);
    const reviewer = allowed.find(
      (u) =>
        u.id === b.id &&
        u.id !== m.id &&
        u.id !== c.decisionBy &&
        ["Intake", "Independent"].includes(u.role),
    );
    check(
      reviewer && !(await implicatedLater(tx, c, reviewer)),
      "Choose another eligible reviewer.",
      409,
    );
    await grant(tx, reviewer, ref, "Review requested");
    await audit(tx, tenant, m.id, "Requested review by " + reviewer.id, ref);
    return { updated: true };
  } else if (action === "Severity") {
    check(senior);
    await tx.incident.update({
      where,
      data: {
        severity: z.enum(["Standard", "High", "Critical"]).parse(b.value),
      },
    });
  } else if (action === "Hold") {
    check(senior);
    check(!c.hold, "Already on hold.", 409);
    await tx.incident.update({ where, data: { hold: true } });
  } else if (action === "Release hold") {
    check(senior && c.hold && c.holdReleaseBy !== m.id);
    const second = allowed.some(
      (u) =>
        u.id === c.holdReleaseBy &&
        granted.includes(u.id) &&
        ["Intake", "Independent"].includes(u.role),
    );
    await add(
      tx,
      c,
      second ? "Hold released" : "Hold release requested",
      b.text,
      m.id,
    );
    await tx.incident.update({
      where,
      data: { hold: !second, holdReleaseBy: second ? null : m.id },
    });
    if (!second)
      for (const u of allowed.filter(
        (u) =>
          u.id !== m.id &&
          granted.includes(u.id) &&
          ["Intake", "Independent"].includes(u.role),
      ))
        await notify(tx, u, "Hold review", ref);
    await audit(
      tx,
      tenant,
      m.id,
      second ? "Hold released" : "Hold release requested",
      ref,
    );
    return { updated: true };
  } else if (action === "Schedule") {
    check(!c.optedOut, "Reporter opted out.", 409);
    const days = z
      .union([z.literal(30), z.literal(60), z.literal(90), z.literal(180)])
      .parse(b.days);
    await tx.incident.update({
      where,
      data: { followUp: new Date(Date.now() + days * 86400000) },
    });
  } else if (action === "Record") {
    const kind = z
      .enum([
        "Message",
        "Internal note",
        "Plan",
        "Task",
        "Witness",
        "Interview",
        "Finding",
        "Root cause",
        "Corrective action",
        "Preventive action",
        "Protection action",
        "Recommendation",
        "Protection assessment",
      ])
      .parse(b.kind);
    if (tracked.includes(kind)) {
      check(c.stage !== "Closed", "Reopen the case before adding work.", 409);
      const owner = allowed.find((u) => u.id === b.id);
      check(
        owner &&
          (await tx.access.findFirst({
            where: { ...data, userId: owner.id, excluded: false },
          })),
        "Assign case access to the task owner first.",
        409,
      );
      const due = z.coerce
        .date()
        .parse(z.iso.date().parse(b.due) + "T23:59:59.999Z");
      await add(tx, c, kind, b.text, owner.id, due);
      await notify(
        tx,
        owner,
        kind === "Task" ? "Investigation task" : kind,
        ref,
      );
    } else await add(tx, c, kind, b.text, m.id);
  } else if (action === "Complete") {
    const id = str().parse(b.id);
    const r = await tx.entry.updateMany({
      where: {
        ...data,
        id,
        kind: { in: tracked },
        done: false,
        ...(!senior ? { userId: m.id } : {}),
      },
      data: { done: true },
    });
    check(r.count);
    await audit(tx, tenant, m.id, "Completed work " + id, ref);
    return { updated: true };
  } else {
    const stage = str().parse(b.stage);
    check(
      steps[c.stage].includes(stage),
      "Refresh the case to see valid transitions.",
      409,
    );
    if (
      [
        "Initial Review",
        "Triage",
        "Assigned",
        "Resolved",
        "Closed",
        "Reopened",
      ].includes(stage)
    )
      check(senior);
    if (stage === "Assigned")
      check(
        allowed.some((u) => u.id === c.owner && granted.includes(u.id)),
        "Assign an eligible handler first.",
        409,
      );
    if (stage === "Initial Review" && !c.acknowledged) {
      await add(tx, c, "Acknowledgement", b.text, m.id);
      await tx.incident.update({ where, data: { acknowledged: new Date() } });
    }
    if (["Decision Review", "Resolved", "Closed"].includes(stage)) {
      check(
        !(await tx.entry.count({
          where: { ...data, kind: { in: tracked }, done: false },
        })),
        "Complete open tasks and actions first.",
        409,
      );
    }
    if (stage === "Decision Review") {
      for (const u of allowed.filter(
        (u) =>
          u.id !== m.id &&
          granted.includes(u.id) &&
          ["Intake", "Independent"].includes(u.role),
      ))
        await notify(tx, u, "Decision review", ref);
      await add(tx, c, "Finding", b.text, m.id);
      await tx.incident.update({
        where,
        data: {
          decisionBy: m.id,
          outcome: z
            .enum([
              "Substantiated",
              "Unsubstantiated",
              "Inconclusive",
              "Referred",
              "Out of scope",
            ])
            .parse(b.outcome),
        },
      });
    }
    if (stage === "Under Investigation" && c.stage === "Decision Review") {
      check(
        senior && m.id !== c.decisionBy,
        "A separate reviewer must request changes.",
        409,
      );
      await add(tx, c, "Changes requested", b.text, m.id);
      for (const person of allowed.filter(
        (u) =>
          u.id !== m.id &&
          granted.includes(u.id) &&
          (u.id === c.decisionBy || u.id === c.owner),
      ))
        await notify(tx, person, "Changes requested", ref);
      await tx.incident.update({
        where,
        data: { decisionBy: null, outcome: null },
      });
    }
    if (stage === "Resolved") {
      check(
        c.decisionBy && c.decisionBy !== m.id,
        "Another authorised intake or independent officer must approve.",
        409,
      );
      await add(tx, c, "Approval", b.text, m.id);
      await tx.incident.update({ where, data: { resolution: new Date() } });
    }
    if (stage === "Closed") await add(tx, c, "Feedback", b.text, m.id);
    if (stage === "Reopened") {
      await add(tx, c, "Reopen reason", b.text, m.id);
      await tx.incident.update({
        where,
        data: { decisionBy: null, resolution: null, outcome: null },
      });
    }
    await tx.incident.update({ where, data: { stage } });
  }
  await audit(
    tx,
    tenant,
    m.id,
    action +
      (action === "Transition"
        ? " " + b.stage
        : action === "Record"
          ? " " + b.kind
          : action === "Assign"
            ? " " + b.id
            : ""),
    ref,
  );
  return { updated: true };
}
export async function reminders(tx: Tx, tenant: string, now = new Date()) {
  const people = await roster(tx, tenant);
  const cases = await tx.incident.findMany({
    where: {
      tenant,
      test: false,
      OR: [{ stage: { not: "Closed" } }, { followUp: { lte: now } }],
    },
  });
  for (const c of cases) {
    const { ref } = c;
    if (c.followUp && c.followUp <= now && !c.optedOut) {
      await add(
        tx,
        c,
        "Check-in",
        "Have you experienced unfair treatment, threats or changes at work since reporting? You can request help or report retaliation here.",
      );
      await tx.incident.update({
        where: byRef(tenant, ref),
        data: { followUp: null },
      });
      await audit(tx, tenant, "system", "Mailbox check-in", ref);
    }
    if (c.stage === "Closed") continue;
    const tasks = await tx.entry.findMany({
      where: {
        tenant,
        ref,
        kind: { in: tracked },
        done: false,
        due: { lte: new Date(+now + 86400000) },
      },
    });
    for (const task of tasks) {
      const owner = people.find(
        (u) => u.id === task.userId && (!u.expiry || u.expiry > now),
      );
      if (
        !owner ||
        !(await tx.access.findFirst({
          where: { tenant, ref, userId: owner.id, excluded: false },
        }))
      )
        continue;
      const kind = task.due! < now ? "Action overdue" : "Action due soon";
      await notify(
        tx,
        owner,
        kind,
        ref,
        [ref, owner.id, task.id, kind].join("-"),
      );
    }
    const due = c.acknowledged ? c.feedbackDue : c.ackDue;
    if (+due > +now + 86400000) continue;
    const kind = due < now ? "Overdue" : "Due soon";
    const access = await tx.access.findMany({
      where: { tenant, ref, excluded: false },
    });
    for (const m of people.filter((m) => access.some((a) => a.userId === m.id)))
      await notify(tx, m, kind, ref, [ref, m.id, kind, +due].join("-"));
  }
}
