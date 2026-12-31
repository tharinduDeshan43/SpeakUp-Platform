"use client";
import { WorkspaceArt } from "./art";
import { useState } from "react";
import {
  LayoutDashboard,
  ClipboardList,
  BriefcaseBusiness,
  ChartNoAxesCombined,
  Files,
  ShieldCheck,
  CalendarDays,
  ChevronDown,
  ArrowRight,
  Menu,
  X,
  Inbox,
  Clock3,
  CheckCircle2,
  MessagesSquare,
  MessageSquareLock,
  LockKeyhole,
  BookOpen,
  UsersRound,
  ArrowUpRight,
  ArrowDownRight,
  FileText,
} from "lucide-react";
import {
  api,
  fd,
  Field,
  Logo,
  Origins,
  Submit,
  useData,
  useJob,
  here,
} from "./ui";
import { subscriptionsEnabled } from "../shared/features";
import { pages } from "./copy";
const groups: Record<string, string[]> = {
  Product: [
    "product",
    "features",
    "whistleblowing",
    "live-chat",
    "investigations",
    "compliance",
  ],
  Solutions: [
    "grievances",
    "surveys",
    "exit",
    "industries",
    "size",
    "countries",
  ],
  Resources: ["resources", "blog", "faq", "security", "help", "status"],
  Company: ["about", "partners", "partner", "contact"],
  Regions: ["eu", "uae", "sri-lanka", "singapore"],
  Legal: ["privacy", "terms", "data"],
};
const highlights = [
  ["whistleblowing", MessageSquareLock],
  ["live-chat", MessagesSquare],
  ["investigations", BriefcaseBusiness],
  ["surveys", UsersRound],
] as const;

function FeatureCards() {
  return (
    <div className="columns feature-grid">
      {highlights.map(([slug, Icon]) => (
        <a className="card" key={slug} href={here("/" + slug)}>
          <Icon aria-hidden />
          <h3>{pages[slug][0]}</h3>
          <p>{pages[slug][1]}</p>
          <ArrowRight size={18} aria-hidden />
        </a>
      ))}
    </div>
  );
}

function ChatExample() {
  return (
    <figure className="case-chat chat-example">
      <figcaption className="row">
        <MessagesSquare size={18} aria-hidden />
        <strong>Example conversation</strong>
      </figcaption>
      <div className="chat-log">
        <article className="chat-bubble">
          <header>
            <strong>Case team</strong>
          </header>
          Which fire exit was blocked?
        </article>
        <article className="chat-bubble outgoing">
          <header>
            <strong>Reporter</strong>
          </header>
          The east exit, next to the loading bay.
        </article>
      </div>
    </figure>
  );
}

export function Market({
  path,
  origins: o,
}: {
  path: string;
  origins: Origins;
}) {
  const [menu, open] = useState(""),
    [mobile, toggle] = useState(false);
  const links = (list: string[]) =>
    list.map((k) => (
      <a key={k} href={here("/" + k)}>
        {pages[k][0]}
      </a>
    ));
  const page = Object.hasOwn(pages, path) ? pages[path] : undefined;
  const kind = (
    {
      demo: "Demo",
      contact: "Contact",
      partner: "Partner",
      help: "Support",
    } as Record<string, string>
  )[path];
  return (
    <div
      className="market"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          open("");
          toggle(false);
        }
      }}
    >
      <header className="top">
        <div className="row wide">
          <Logo />
          <nav className={mobile ? "mobile-open" : ""}>
            {["Product", "Solutions", "Resources"].map((label) => (
              <div
                className="dropdown"
                key={label}
                onBlur={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget)) open("");
                }}
              >
                <button
                  className="plain"
                  aria-expanded={menu === label}
                  onClick={() => open(menu === label ? "" : label)}
                >
                  {label}
                  <ChevronDown size={14} />
                </button>
                {menu === label && (
                  <div className="pop">{links(groups[label])}</div>
                )}
              </div>
            ))}
            {subscriptionsEnabled && <a href={here("/pricing")}>Pricing</a>}
            <a href={here("/about")}>About us</a>
          </nav>
          <div className="row">
            <a href={o.staff} className="login">
              Log in
            </a>
            <a className="btn" href={o.staff + "/register"}>
              Get started <ArrowRight size={16} />
            </a>
            <button
              aria-label="Menu"
              className="plain mobile-menu"
              onClick={() => toggle(!mobile)}
            >
              {mobile ? <X /> : <Menu />}
            </button>
          </div>
        </div>
      </header>
      {!path ? (
        <main>
          <section className="hero marketing-hero">
            <div className="hero-copy">
              <div className="eyebrow">
                <ShieldCheck size={17} /> Whistleblowing &amp; ethics platform
              </div>
              <h1>
                A safer way to <span>speak up.</span>
              </h1>
              <p>
                Give employees a confidential way to raise concerns. Your team
                can manage cases and follow up through{" "}
                <a className="link" href={here("/live-chat")}>
                  live chat
                </a>
                .
              </p>
              <div className="row center">
                <a className="btn" href={o.staff + "/register"}>
                  Create a workspace <ArrowRight size={19} />
                </a>
                <a className="btn outline" href={here("/demo")}>
                  <CalendarDays size={18} /> Book a demo
                </a>
              </div>
            </div>
            <div className="hero-art">
              <WorkspaceArt kind="report" />
            </div>
          </section>
          <section className="wrap intro">
            <h2>From first report to follow-up</h2>
            <FeatureCards />
          </section>
        </main>
      ) : (
        <main className="wrap inside">
          <div className="card">
            <a className="link" href={here("/")}>
              ← Home
            </a>
            <h1>{page?.[0] || "Page unavailable"}</h1>
            {page?.slice(1).map((x) => (
              <p key={x}>{x}</p>
            ))}
            {path === "features" && (
              <section>
                <h2 className="sr-only">Explore features</h2>
                <FeatureCards />
              </section>
            )}
            {path === "live-chat" && <ChatExample />}
            {kind ? (
              <Contact kind={kind} />
            ) : subscriptionsEnabled && path === "pricing" ? (
              <Plans href={o.staff + "/register"} />
            ) : path === "status" ? (
              <Status />
            ) : path === "countries" ? (
              <div className="stack">{links(groups.Regions)}</div>
            ) : (
              page && (
                <a
                  href={here(path === "partners" ? "/partner" : "/contact")}
                  className="btn"
                >
                  {path === "partners" ? "Become a partner" : "Contact us"}{" "}
                  <ArrowRight size={17} />
                </a>
              )
            )}
          </div>
        </main>
      )}
      <footer>
        <div className="wide">
          <Logo />
          <div className="foot">
            {Object.entries(groups).map(([name, list]) => (
              <div key={name}>
                <strong>{name}</strong>
                {links(list)}
              </div>
            ))}
          </div>
          <small>© SpeakUp</small>
        </div>
      </footer>
    </div>
  );
}
function Contact({ kind }: { kind: string }) {
  const j = useJob(),
    [done, set] = useState(false);
  return done ? (
    <p className="success">
      Your request was saved in the local support queue.
    </p>
  ) : (
    <form
      onSubmit={(e) => {
        const d = fd(e);
        j.run(async () => {
          await api("contact", { ...d, kind });
          set(true);
        });
      }}
    >
      <Field label="Name" name="name" />
      <Field label="Email" name="email" type="email" />
      <Field
        label="Message · Fictional details only"
        name="message"
        area
        maxLength={2500}
      />
      {j.feedback}
      <Submit busy={j.busy}>Send request</Submit>
    </form>
  );
}
function Status() {
  const d = useData("health");
  return (
    <>
      {d.state}
      {d.data && <p className="success">API and database responded.</p>}
      <button onClick={() => d.run(d.reload)}>Check again</button>
    </>
  );
}
function Plans({ href }: { href: string }) {
  const d = useData("plans");
  return (
    <>
      {d.state}
      <div className="columns">
        {d.data?.map((p: any) => (
          <div className="card" key={p.id}>
            <h3>{p.id}</h3>
            <h2>${p.usd}</h2>
            <p>
              {p.cap > 1000000
                ? "Large organisations"
                : "Up to " + p.cap + " employees"}
            </p>
          </div>
        ))}
      </div>
      <a className="btn" href={href}>
        Start free trial
      </a>
    </>
  );
}
const colors = ["#7050ee", "#3487ed", "#ec921e", "#14ab87"];
function Line({
  values,
  color,
  big = false,
}: {
  values: number[];
  color: string;
  big?: boolean;
}) {
  const h = big ? 128 : 35,
    w = big ? 480 : 86;
  const pts = values.map((v, i) => [
    (i * w) / (values.length - 1),
    h - 3 - (v * (h - 7)) / Math.max(1, ...values),
  ]);
  const d = pts
    .map(([x, y], i) => {
      if (!i) return "M0 " + y;
      const [a, b] = pts[i - 1];
      const m = (a + x) / 2;
      return "C" + m + " " + b + " " + m + " " + y + " " + x + " " + y;
    })
    .join(" ");
  const id = "gradient" + color.slice(1) + big;
  return (
    <svg
      viewBox={"0 0 " + w + " " + h}
      className={big ? "trend" : "spark"}
      preserveAspectRatio="none"
      aria-hidden
    >
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop stopColor={color} stopOpacity=".24" />
          <stop offset="1" stopColor={color} stopOpacity=".01" />
        </linearGradient>
      </defs>
      <path d={d + "V" + h + "H0Z"} fill={"url(#" + id + ")"} />
      <path d={d} fill="none" stroke={color} strokeWidth={big ? 3 : 1.9} />
    </svg>
  );
}
export function Stats({ rows, weeks = 12 }: { rows: any[]; weeks?: number }) {
  const groups = [
    rows,
    rows.filter((x) => x.stage !== "Closed" && x.stage !== "Resolved"),
    rows.filter((x) => x.stage === "Received"),
    rows.filter((x) => ["Closed", "Resolved"].includes(x.stage)),
  ];
  const week = (arr: any[]) =>
    Array.from(
      { length: weeks },
      (_, i) =>
        arr.filter((x) => Math.floor(x.day / 7) === i + 12 - weeks).length,
    );
  return (
    <>
      <div className="metrics">
        {[Files, BriefcaseBusiness, Clock3, CheckCircle2].map((Icon, i) => (
          <div key={i} className="metric">
            <div className="row">
              <span style={{ color: colors[i], background: colors[i] + "16" }}>
                <Icon size={17} />
              </span>
              {["Total reports", "Open cases", "Pending review", "Resolved"][i]}
            </div>
            <div className="row spread">
              <b>{groups[i].length}</b>
              <Line values={week(groups[i])} color={colors[i]} />
            </div>
          </div>
        ))}
      </div>
      <div className="plots">
        <div>
          <strong>Reporting trends</strong>
          <Line big values={week(rows)} color={colors[0]} />
          <div className="spread row">
            <small>{weeks} weeks ago</small>
            <small>Now</small>
          </div>
        </div>
        <div>
          <strong>Reports by category</strong>
          <Donut rows={rows} />
        </div>
      </div>
    </>
  );
}
function Donut({ rows }: { rows: any[] }) {
  const labels = [...new Set<string>(rows.map((x) => x.category))];
  let start = 0;
  const slices = labels.map((label, i) => {
    const end =
      start +
      (100 * rows.filter((x) => x.category === label).length) / rows.length;
    const part = colors[i % 4] + " " + start + "% " + end + "%";
    start = end;
    return part;
  });
  return (
    <div className="row">
      <div
        className="donut"
        style={{ background: "conic-gradient(" + slices.join(",") + ")" }}
      >
        <b>{rows.length}</b>
      </div>
      <div>
        {labels.map((l, i) => (
          <small className="row" key={l}>
            <i style={{ background: colors[i % 4] }} />
            {l}
          </small>
        ))}
      </div>
    </div>
  );
}
function Preview() {
  const d = useData("sample"),
    [tab, select] = useState(0),
    [span, range] = useState("84");
  const rows = d.data?.filter((x: any) => x.day >= 84 - Number(span));
  const tabs = [
    "Overview",
    "Case inbox",
    "Investigations",
    "Analytics",
    "Reports",
  ];
  return (
    <div className="preview">
      <div className="screen">
        <aside>
          <Logo />
          {[
            LayoutDashboard,
            Inbox,
            BriefcaseBusiness,
            ChartNoAxesCombined,
            FileText,
          ].map((Icon, i) => (
            <button
              key={i}
              className={tab === i ? "active" : ""}
              onClick={() => select(i)}
            >
              <Icon size={17} />
              {tabs[i]}
            </button>
          ))}
          <small>
            <LockKeyhole size={14} /> Sample workspace
          </small>
        </aside>
        <div className="view">
          <div className="spread row">
            <h3>
              {tab === 0 ? "Dashboard" : tabs[tab]}{" "}
              <small className="sample">Sample</small>
            </h3>
            <div className="row">
              <label className="range">
                <CalendarDays size={15} />
                <select
                  aria-label="Sample period"
                  value={span}
                  onChange={(e) => range(e.target.value)}
                >
                  <option value="84">Last 12 weeks</option>
                  <option value="56">Last 8 weeks</option>
                  <option value="28">Last 4 weeks</option>
                </select>
              </label>
              <span className="avatar">JD</span>
            </div>
          </div>
          {d.state}
          {rows &&
            (tab === 0 ? (
              <Stats rows={rows} weeks={Number(span) / 7} />
            ) : tab === 3 ? (
              <Donut rows={rows} />
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Sample</th>
                    <th>Category</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {rows
                    .filter((x: any) =>
                      tab === 2
                        ? x.stage === "Under investigation"
                        : tab === 1
                          ? x.stage === "Received"
                          : true,
                    )
                    .slice(-6)
                    .map((x: any, i: number) => (
                      <tr key={i}>
                        <td>{i + 1}</td>
                        <td>{x.category}</td>
                        <td>{x.stage}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            ))}
        </div>
      </div>
    </div>
  );
}
