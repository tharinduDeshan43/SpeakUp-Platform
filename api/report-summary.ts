import { check, type Tx } from "./base";
import { steps } from "./cases";
import { minimumReports, type ReportSummary } from "../shared/report-summary";

const small = (n: number) => n > 0 && n < minimumReports;
type Status = ReportSummary["statuses"][number];

// Roll up rare stages within their own open/resolved group. If the remainder
// would still be too small, combine it with the smallest publishable stage.
function combine(rows: Status[], resolved: boolean) {
  const visible = rows.filter((row) => !small(row.count));
  let rest = rows.reduce((n, row) => n + (small(row.count) ? row.count : 0), 0);
  if (!rest) return visible;
  if (small(rest)) {
    const smallest = visible.reduce((a, b) => (a.count <= b.count ? a : b));
    rest += smallest.count;
    visible.splice(visible.indexOf(smallest), 1);
  }
  visible.push({
    stage: resolved
      ? "Resolved or closed"
      : visible.length
        ? "Other open stages"
        : "Open stages",
    count: rest,
    resolved,
  });
  return visible;
}

export async function reportSummary(
  tx: Tx,
  tenant: string,
): Promise<ReportSummary> {
  const groups = await tx.incident.groupBy({
    by: ["stage"],
    where: { tenant, test: false },
    _count: { _all: true },
  });
  const counts = new Map(groups.map((g) => [g.stage, g._count._all]));
  const openRows: Status[] = [],
    resolvedRows: Status[] = [];
  let open = 0,
    resolved = 0;
  // Use only fixed workflow names. Never forward an arbitrary database label.
  for (const stage of Object.keys(steps)) {
    const count = counts.get(stage);
    if (!count) continue;
    const done = stage === "Resolved" || stage === "Closed";
    (done ? resolvedRows : openRows).push({ stage, count, resolved: done });
    if (done) resolved += count;
    else open += count;
  }
  check(
    openRows.length + resolvedRows.length === groups.length,
    "Unknown report status.",
    500,
  );
  const total = open + resolved;
  // Withhold both sides to prevent deriving a small count by subtraction.
  if (small(open) || small(resolved))
    return {
      total: small(total) ? null : total,
      open: null,
      resolved: null,
      statuses: [],
      combined: false,
    };
  const statuses = [
    ...combine(openRows, false),
    ...combine(resolvedRows, true),
  ];
  return {
    total,
    open,
    resolved,
    statuses,
    combined: statuses.length < groups.length,
  };
}
