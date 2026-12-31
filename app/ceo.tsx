import { Files, Clock3, CircleCheck, LockKeyhole } from "lucide-react";
import { minimumReports, type ReportSummary } from "../shared/report-summary";

const number = new Intl.NumberFormat("en");
export function CEOOverview({ summary }: { summary: ReportSummary }) {
  const { total, open, resolved, statuses, combined } = summary;
  const cards = [
    ["Total reports", total, Files, "All forms"],
    ["Open", open, Clock3, "Includes reopened"],
    ["Resolved", resolved, CircleCheck, "Includes closed"],
  ] as const;
  const rate = total && resolved !== null ? (100 * resolved) / total : null;
  return (
    <div className="ceo stack">
      <dl className="ceo-totals">
        {cards.map(([label, count, Icon, hint]) => (
          <div className="card" key={label}>
            <dt>
              <span>
                <Icon size={18} aria-hidden />
              </span>
              {label}
            </dt>
            <dd>
              {count === null ? (
                <span className="ceo-hidden">
                  {label === "Total reports"
                    ? "Under " + minimumReports
                    : "Hidden"}
                </span>
              ) : (
                number.format(count)
              )}
            </dd>
            <dd>
              <small>{hint}</small>
            </dd>
          </div>
        ))}
      </dl>
      {total && rate !== null ? (
        <div className="ceo-charts">
          <section className="card">
            <h2>Resolution rate</h2>
            <div
              className="ceo-ring"
              style={{
                background: `conic-gradient(var(--done) ${rate}%, var(--open) 0)`,
              }}
            >
              <strong>
                {rate > 0 && rate < 0.1
                  ? "<0.1"
                  : rate > 99.9 && rate < 100
                    ? ">99.9"
                    : +rate.toFixed(1)}
                %
              </strong>
            </div>
            <div className="ceo-key">
              <span>Open</span>
              <span>Resolved</span>
            </div>
            <p>Share of all reports currently resolved or closed.</p>
          </section>
          <section className="card">
            <h2>Reports by status</h2>
            <dl className="ceo-breakdown">
              {statuses.map(({ stage, count, resolved: done }) => (
                <div key={stage}>
                  <dt>
                    {stage === "Resolved"
                      ? "Resolved, awaiting closure"
                      : stage}
                  </dt>
                  <dd>{number.format(count)}</dd>
                  <dd className="ceo-track" aria-hidden>
                    <span
                      style={{
                        width: (100 * count) / total + "%",
                        background: done ? "var(--done)" : "var(--open)",
                      }}
                    />
                  </dd>
                </div>
              ))}
            </dl>
            {combined && (
              <p>
                Small status groups are combined to protect confidentiality.
              </p>
            )}
          </section>
        </div>
      ) : (
        <section className="card">
          <h2>
            {total === 0 ? "No reports yet" : "Status counts are private"}
          </h2>
          <p>
            {total === 0
              ? "This dashboard updates when you refresh after a report comes in."
              : `Counts from 1 to ${minimumReports - 1} are hidden. We also hide related counts and the resolution rate when they could reveal a small group.`}
          </p>
        </section>
      )}
      <p className="ceo-privacy">
        <LockKeyhole size={16} aria-hidden />
        This dashboard shows totals only. Individual reports, messages and files
        stay with the case team.
      </p>
    </div>
  );
}
