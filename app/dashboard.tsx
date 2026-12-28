"use client";
import {
  ArrowUpRight,
  ArrowRight,
  CheckCircle2,
  FileText,
  Users,
  ClipboardCheck,
  Files,
  Inbox,
  UserCheck,
  Clock3,
  PencilLine,
  type LucideIcon,
} from "lucide-react";

export const tabHelp: Record<string, string> = {
  "Portal setup": "Create, test and publish your reporting forms.",
  Team: "Invite team members and manage their access.",
  Readiness: "Check the setup of your selected reporting form.",
  Integration: "Share your published form with a link or QR code.",
  Cases: "Review reports and track your assignments.",
  Feedback: "Manage surveys and review responses.",
  Operations: "Manage support requests and review platform services.",
  Ethics: "Access your company’s ethics tools.",
};

type Metric = [string, number, LucideIcon];
export function Metrics({ items }: { items: Metric[] }) {
  return (
    <dl className="metrics">
      {items.map(([label, value, Icon]) => (
        <div key={label}>
          <dt>
            <span className="tile">
              <Icon size={21} />
            </span>
            {label}
          </dt>
          <dd>{value.toLocaleString("en-US")}</dd>
        </div>
      ))}
    </dl>
  );
}

export function CaseMetrics({
  items,
  id,
}: {
  items: { owner?: string; stage: string }[];
  id: string;
}) {
  return (
    <Metrics
      items={[
        ["Total cases", items.length, Inbox],
        [
          "My assignments",
          items.filter((r) => r.owner === id).length,
          UserCheck,
        ],
        ["Unassigned", items.filter((r) => !r.owner).length, Clock3],
      ]}
    />
  );
}

type FormRow = { name: string; slug: string; version: number };
type MemberRow = { active: boolean; verified: boolean; expiry: string | null };
export function Overview({
  me,
  select,
  edit,
  busy,
}: {
  me: {
    name: string;
    forms: FormRow[];
    members: MemberRow[];
    form: string;
    site: string;
  };
  select: (tab: string) => void;
  edit: (slug: string) => void;
  busy: boolean;
}) {
  const live = me.forms.filter((f) => f.version).length;
  const members = me.members.filter(
    (m) => m.active && (!m.expiry || Date.parse(m.expiry) > Date.now()),
  );
  const verified = members.filter((m) => m.verified).length;
  const pending = members.length - verified;
  return (
    <>
      <div className="welcome">
        <svg
          viewBox="0 0 540 200"
          preserveAspectRatio="xMaxYMax slice"
          aria-hidden="true"
        >
          <circle cx="375" cy="105" r="72" fill="#ffdfbc" />
          {[88, 110, 135, 164].map((r) => (
            <circle
              key={r}
              cx="375"
              cy="105"
              r={r}
              fill="none"
              stroke="#fff"
              opacity=".19"
            />
          ))}
          <path
            d="M0 124L110 47L195 105L245 74L333 124L460 59L540 92V200H0Z"
            fill="#c4acff"
          />
          <path
            d="M0 60L100 110L180 72L313 143L435 99L540 50V200H0Z"
            fill="#9873ef"
          />
          <path
            d="M0 80L143 121L184 114L335 171L540 81V200H0Z"
            fill="#7350d7"
          />
          <path
            d="M0 60L120 105L214 161L278 178L342 162L435 151L540 119V200H0Z"
            fill="#5230b3"
          />
          <path d="M0 150L114 96L268 172L390 200H0Z" fill="#432594" />
          <path
            d="m408 39 7 3 8 -5m12 15 5 2 6 -4m-66 10 5 2 6 -4"
            fill="none"
            stroke="#452582"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
        <div>
          <h2>Welcome, {me.name.split(" ")[0]}</h2>
          <p>
            {live
              ? "Your reporting portal is live."
              : "Get your reporting portal ready to share."}
          </p>
          <button className="outline" onClick={() => select("Portal setup")}>
            Manage forms
            <ArrowRight size={16} />
          </button>
        </div>
      </div>
      <Metrics
        items={[
          ["Reporting forms", me.forms.length, Files],
          ["Published forms", live, CheckCircle2],
          ["Verified members", verified, Users],
        ]}
      />
      <div className="overview-grid">
        <div className="card forms-table">
          <div className="row spread">
            <h2>Reporting forms</h2>
            <span className="tag">
              {me.forms.length - live} draft
              {me.forms.length - live === 1 ? "" : "s"}
            </span>
          </div>
          {me.forms.map((f) => (
            <div key={f.slug} className="form-row">
              <span className="tile">
                <FileText size={19} />
              </span>
              <div>
                <strong>{f.name}</strong>
                <small>
                  /{me.site}
                  {f.slug && "/form/" + f.slug}
                </small>
              </div>
              <span className={f.version ? "tag live" : "tag draft"}>
                {f.version ? "Published" : "Draft"}
              </span>
              <button
                className="outline"
                disabled={busy}
                aria-label={"Edit " + f.name}
                onClick={() => edit(f.slug)}
              >
                <PencilLine size={16} />
                Edit
              </button>
            </div>
          ))}
        </div>
        <div className="card shortcuts">
          <h2>Quick actions</h2>
          <button
            className="plain"
            onClick={() => {
              select("Team");
              window.scrollTo(0, 0);
            }}
          >
            <Users size={19} />
            <span>
              Manage team
              <small>
                {pending
                  ? pending + " awaiting verification"
                  : "View members and roles"}
              </small>
            </span>
            <ArrowUpRight size={17} />
          </button>
          <button
            className="plain"
            onClick={() => {
              select("Readiness");
              window.scrollTo(0, 0);
            }}
          >
            <ClipboardCheck size={19} />
            <span>
              Review readiness
              <small>{me.forms.find((f) => f.slug === me.form)?.name}</small>
            </span>
            <ArrowUpRight size={17} />
          </button>
        </div>
      </div>
    </>
  );
}
