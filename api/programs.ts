import { Tx, check, str, audit, read, seal, token, mac } from "./base";
import { Member } from "@prisma/client";
import { z } from "zod";
const questions = z.array(str(240)).min(1).max(30);
const ballot = (tenant: string, id: string, code: string) =>
  mac(["ballot", tenant, id, code].join(":"));
export async function respond(tx: Tx, tenant: string, b: any) {
  const id = z.string().uuid().parse(b.id);
  const c = await tx.campaign.findUnique({
    where: { tenant_id: { tenant, id } },
  });
  check(c && !c.closed, "This questionnaire is unavailable.", 404);
  const prompts = questions.parse(c.questions);
  if (!b.scores)
    return {
      type: c.type,
      title: c.title,
      questions: prompts,
      minimum: c.minimum,
      codesRequired: c.codesRequired,
    };
  const scores = z
    .array(z.number().int().min(1).max(5))
    .length(prompts.length)
    .parse(b.scores);
  if (c.codesRequired) {
    const digest = ballot(tenant, id, str(80).parse(b.code));
    const consumed = await tx.ballot.deleteMany({
      where: { tenant, campaign: id, digest },
    });
    check(
      consumed.count === 1,
      "This participation code is invalid or has already been used.",
      409,
    );
  }
  await tx.answer.create({
    data: {
      tenant,
      campaign: id,
      scores: seal("answer" + tenant + id, JSON.stringify(scores)),
    },
  });
  return { received: true };
}
export async function campaigns(tx: Tx, m: Member, b: any) {
  check(["Survey", "Owner"].includes(m.role));
  const { tenant } = m;
  if (b.action === "create") {
    const fields = z
      .object({
        title: str(100),
        type: z.enum(["Exit", "Survey"]),
        minimum: z.number().int().min(5).max(10000),
        questions,
      })
      .parse(b);
    const quantity = z
      .number()
      .int()
      .min(0)
      .max(2000)
      .default(0)
      .parse(b.quantity);
    check(
      !quantity || quantity >= fields.minimum,
      "Issue at least as many codes as the release threshold.",
      400,
    );
    const c = await tx.campaign.create({
      data: { tenant, ...fields, codesRequired: quantity > 0 },
    });
    const codes = Array.from({ length: quantity }, () => token());
    if (quantity)
      await tx.ballot.createMany({
        data: codes.map((code) => ({
          tenant,
          campaign: c.id,
          digest: ballot(tenant, c.id, code),
        })),
      });
    await audit(tx, tenant, m.id, "Published campaign " + c.id);
    return { id: c.id, ...(quantity ? { codes } : {}) };
  }
  if (b.action === "close") {
    const id = str().parse(b.id);
    const updated = await tx.campaign.updateMany({
      where: { tenant, id, closed: false },
      data: { closed: true },
    });
    check(updated.count, "Campaign is already closed or unavailable.", 409);
    await tx.ballot.deleteMany({ where: { tenant, campaign: id } });
    await audit(tx, tenant, m.id, "Closed campaign " + id);
    return { closed: true };
  }
  const all = await tx.campaign.findMany({
    where: { tenant },
    orderBy: { created: "desc" },
  });
  return Promise.all(
    all.map(async (c) => {
      if (!c.closed) return { ...c, results: null };
      const rows = await tx.answer.findMany({
        where: { tenant, campaign: c.id },
        select: { scores: true },
      });
      if (rows.length < c.minimum) return { ...c, results: null };
      const sums = questions.parse(c.questions).map(() => 0);
      for (const row of rows) {
        const scores: number[] = JSON.parse(
          read("answer" + tenant + c.id, row.scores),
        );
        scores.forEach((n, i) => (sums[i] += n));
      }
      return {
        ...c,
        count: rows.length,
        results: sums.map((n) => Number((n / rows.length).toFixed(2))),
      };
    }),
  );
}
export async function ethics(tx: Tx, m: Member, b: any) {
  const { tenant, id: userId } = m,
    reviewer = m.role === "Compliance",
    editor = m.role === "Owner";
  check(!["Partner", "External", "Platform"].includes(m.role));
  if (b.action === "declare") {
    const d = z
      .object({
        kind: z.enum([
          "Annual conflict",
          "Event conflict",
          "Gift",
          "Hospitality",
        ]),
        detail: str(3000),
        party: str(),
        currency: z.enum(["USD", "EUR", "GBP", "SGD", "LKR", "AED"]),
        amount: z.number().min(0).max(1e9),
      })
      .parse(b);
    if (["Gift", "Hospitality"].includes(d.kind))
      check(d.amount > 0, "Enter a positive amount.", 400);
    const r = await tx.register.create({
      data: {
        tenant,
        userId,
        kind: d.kind,
        detail: seal(tenant + "declaration", JSON.stringify(d)),
      },
    });
    await audit(tx, tenant, userId, "Declared " + r.id);
    return { id: r.id };
  }
  if (b.action === "decide") {
    check(reviewer);
    const id = str().parse(b.id),
      status = z.enum(["Approved", "Declined"]).parse(b.status);
    const r = await tx.register.updateMany({
      where: { tenant, id, userId: { not: userId }, status: "Pending" },
      data: {
        reviewer: userId,
        status,
        reason: seal(tenant + "review", str(1500).parse(b.reason)),
      },
    });
    check(r.count);
    await audit(tx, tenant, userId, status + " " + id);
    return { status };
  }
  if (b.action === "draft") {
    check(editor);
    const d = z
      .object({
        title: str(),
        content: str(10000),
        kind: z.enum(["Policy", "Training"]),
        question: z.string().max(500),
        correct: z.boolean(),
      })
      .parse(b);
    check(
      d.kind === "Policy" || d.question.trim(),
      "Add an assessment question.",
      400,
    );
    const version =
      (await tx.material.count({ where: { tenant, title: d.title } })) + 1;
    const x = await tx.material.create({
      data: { tenant, author: userId, ...d, version },
    });
    await audit(tx, tenant, userId, "Drafted " + x.id);
    return { version };
  }
  if (b.action === "approve") {
    check(reviewer);
    const id = str().parse(b.id);
    const r = await tx.material.updateMany({
      where: { tenant, id, author: { not: userId }, state: "Draft" },
      data: { state: "Published" },
    });
    check(r.count);
    await audit(tx, tenant, userId, "Published material " + id);
    return { approved: true };
  }
  if (b.action === "complete") {
    const id = str().parse(b.id);
    const x = await tx.material.findFirstOrThrow({
      where: { tenant, id, state: "Published" },
    });
    check(
      x.kind === "Policy" ? b.answer === true : x.correct === b.answer,
      "Review the material and try again.",
      400,
    );
    await tx.completion.create({ data: { tenant, userId, material: id } });
    await audit(tx, tenant, userId, "Completed " + id);
    return { completed: true };
  }
  const regs = await tx.register.findMany({
    where: { tenant, ...(reviewer ? {} : { userId }) },
    orderBy: { created: "desc" },
  });
  const materials = await tx.material.findMany({
    where: { tenant, ...(reviewer || editor ? {} : { state: "Published" }) },
    orderBy: { version: "desc" },
  });
  const completions = await tx.completion.findMany({
    where: { tenant, ...(reviewer || editor ? {} : { userId }) },
  });
  return {
    regs: regs.map((r) => ({
      ...r,
      detail: JSON.parse(read(tenant + "declaration", r.detail)),
      reason: r.reason && read(tenant + "review", r.reason),
    })),
    materials: materials.map(({ correct, ...x }) => ({
      ...x,
      ...(reviewer && x.state === "Draft" ? { correct } : {}),
      completed: completions.some(
        (r) => r.material === x.id && r.userId === userId,
      ),
    })),
    completions,
  };
}
