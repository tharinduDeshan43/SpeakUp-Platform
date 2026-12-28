import { DateTime } from "luxon";
import { check, Tx, audit, settings, mac } from "./base";
import { Member } from "@prisma/client";
// Draft simulation, deliberately separate from the active internal clock.
export const draftProfiles = [
  {
    id: "EU-2019-1937",
    jurisdiction: "EU",
    version: 1,
    review: "Draft",
    source: "https://eur-lex.europa.eu/eli/dir/2019/1937/oj",
    ackDays: 7,
    feedbackMonths: 3,
  },
  {
    id: "ADGM",
    jurisdiction: "Abu Dhabi Global Market",
    version: 1,
    review: "Draft",
    source:
      "https://www.adgm.com/operating-in-adgm/obligations-of-adgm-registered-entities/whistleblowing",
  },
  {
    id: "DFSA",
    jurisdiction: "DIFC",
    version: 1,
    review: "Draft",
    source: "https://www.dfsa.ae/news/dfsa-introduces-whistleblowing-regime",
  },
  {
    id: "CSE",
    jurisdiction: "Sri Lanka",
    version: 1,
    review: "Draft",
    source:
      "https://cdn.cse.lk/pdf/Listing-Rules-Section-9-Corporate-Governance.pdf",
  },
  {
    id: "SGX",
    jurisdiction: "Singapore",
    version: 1,
    review: "Draft",
    source: "https://rulebook.sgx.com/",
  },
] as const;
export function simulateEU(received: Date, zone: string, ack?: Date) {
  const start = DateTime.fromJSDate(received, { zone });
  check(
    start.isValid && (!ack || ack >= received),
    "Invalid time or time zone.",
    400,
  );
  const due = start.plus({ days: draftProfiles[0].ackDays });
  const base = ack ? DateTime.fromJSDate(ack, { zone }) : due;
  return {
    review: "Draft",
    acknowledgement: due.toJSDate(),
    feedback: base.plus({ months: draftProfiles[0].feedbackMonths }).toJSDate(),
  };
}
import { formState } from "./forms";
export async function readiness(
  tx: Tx,
  m: Member,
  exporting: boolean,
  form = "",
) {
  check(m.role === "Owner");
  const { tenant } = m;
  const w = await formState(
    tx,
    await tx.workspace.findUniqueOrThrow({ where: { tenant } }),
    form,
  );
  const members = await tx.member.findMany({
    where: { tenant, active: true, verified: true, reserve: false },
  });
  const count = (role: string) => members.filter((x) => x.role === role).length;
  const config = settings.safeParse(w.draft);
  const checks = [
    ["Intake officer verified", count("Intake") > 0],
    ["Independent recipient verified", count("Independent") > 0],
    [
      "Second reviewer on each route",
      count("Intake") > 1 && count("Independent") > 1,
    ],
    ["Privacy, policy and external information supplied", config.success],
    ["Current draft tested", w.tested],
    ["Channel published", !!w.published],
    [
      "Current draft matches the published configuration",
      !!w.published && JSON.stringify(w.draft) === JSON.stringify(w.published),
    ],
  ] as const;
  const result = {
    checks,
    score: Math.round(
      (checks.filter((x) => x[1]).length / checks.length) * 100,
    ),
    country: w.country,
    profiles: draftProfiles,
  };
  if (!exporting) return result;
  await audit(tx, tenant, m.id, "Exported configuration evidence");
  const history = await tx.revision.findMany({
    where: { tenant, form },
    orderBy: { version: "asc" },
  });
  const events = await tx.event.findMany({
    where: {
      tenant,
      ref: null,
      OR: [
        {
          action: {
            in: history.map(
              ({ version }) =>
                "Published revision " + version + (form ? " " + form : ""),
            ),
          },
        },
        { action: "Saved portal draft" + (form ? " " + form : "") },
        { action: "Company registered" },
      ],
    },
    select: { created: true, action: true, hash: true },
    orderBy: { seq: "asc" },
  });
  const packet = {
    ...result,
    generated: new Date().toISOString(),
    workspace: w.name,
    form,
    history,
    events,
  };
  return { ...packet, integrity: mac(JSON.stringify(packet)) };
}
