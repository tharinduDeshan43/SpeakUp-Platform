"use client";
import { useState, useEffect } from "react";
import {
  api,
  Field,
  fd,
  Logo,
  Origins,
  Submit,
  useData,
  useJob,
  Check,
  date,
  keygen,
  here,
  previewRoot,
} from "./ui";
import { languages } from "./portal";
import { AccessLayout } from "./art";
import { Overview, tabHelp } from "./dashboard";
import { CEOOverview } from "./ceo";
import { Cases } from "./investigate";
import { Programs } from "./programs";
import { publicationChecks } from "../shared/publication";
import {
  LayoutDashboard,
  Menu,
  ShieldCheck,
  ChevronRight,
  RefreshCw,
  Building2,
  Plus,
  Save,
  ArrowRight,
  ArrowLeft,
  Send,
  X,
  LoaderCircle,
  Copy,
  Download,
  Printer,
  ExternalLink,
  CircleCheck,
  CircleDashed,
  Settings2,
  Inbox,
  Users,
  LogOut,
  Link2,
  BookOpen,
  WalletCards,
  ClipboardCheck,
  ChartPie,
} from "lucide-react";
import { subscriptionsEnabled } from "../shared/features";
import { Team } from "./team";
import { Builder, Questions } from "./form-fields";
import { selectedAnswers } from "../shared/form";
import type { RecipientRole } from "../shared/roles";
export function Staff({
  path,
  platform,
  origins: o,
}: {
  path: string[];
  platform: boolean;
  origins: Origins;
}) {
  const [me, set] = useState<any>(),
    [active, setActive] = useState(""),
    [menu, showMenu] = useState(false),
    [adding, startForm] = useState<string | null>(null),
    [teamRole, setTeamRole] = useState<RecipientRole>(),
    [loading, wait] = useState(true),
    [failed, fail] = useState(false);
  const j = useJob();
  const select = (name: string) => {
    if (
      name !== active &&
      document.querySelector("[data-draft-changed]") &&
      !confirm("Leave without saving the changes to this form?")
    )
      return;
    if (
      name !== active &&
      document.querySelector(".batch-save") &&
      !confirm(
        "Have you saved your participation codes? Leaving this page will hide them permanently.",
      )
    )
      return;
    setActive(name);
    showMenu(false);
    startForm(null);
    window.scrollTo(0, 0);
    requestAnimationFrame(() =>
      document.getElementById("work-title")?.focus({ preventScroll: true }),
    );
  };
  const reload = async (form = me?.form || "") => {
    try {
      const next = await api("me", form ? { form } : {});
      if (next.role === "Owner")
        setActive((old) => old || (next.version ? "Overview" : "Portal setup"));
      set(next);
      fail(false);
    } catch (e: any) {
      if (e.status === 401) {
        set(null);
        return;
      }
      fail(true);
      throw e;
    } finally {
      wait(false);
    }
  };
  useEffect(() => {
    void reload().catch(() => {});
    let timer: ReturnType<typeof setTimeout>;
    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        set(null);
        setActive("");
        showMenu(false);
        startForm(null);
        void api("logout").catch(() => {});
      }, 30 * 60000);
    };
    arm();
    window.addEventListener("speak-session", arm);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("speak-session", arm);
    };
  }, []);
  if (loading)
    return (
      <main className="auth card">
        <span className="row center" role="status">
          <LoaderCircle className="spin" />
          Opening workspace…
        </span>
      </main>
    );
  if (failed)
    return (
      <main className="auth card">
        <h1>Connection interrupted</h1>
        <button onClick={() => j.run(reload)}>Retry</button>
        {j.feedback}
      </main>
    );
  if (!me)
    return !platform && path[0] === "register" && !active ? (
      <Register o={o} />
    ) : (
      <Login platform={platform} o={o} onLogin={reload} />
    );
  const owner = me.role === "Owner",
    handler = !!me.cases;
  const tabs: [string, any, boolean][] = [
    ["CEO dashboard", ChartPie, me.role === "CEO"],
    ["Overview", LayoutDashboard, owner],
    ["Operations", Settings2, platform],
    ["Cases", Inbox, handler],
    ["Portal setup", Settings2, owner],
    ["Team", Users, owner],
    ["Readiness", ClipboardCheck, owner],
    ["Integration", Link2, owner && !!me.workspace?.version],
    [
      "Feedback",
      ChartPie,
      !!me.version && ["Owner", "Survey"].includes(me.role),
    ],
    [
      "Ethics",
      BookOpen,
      !["CEO", "Partner", "External", "Platform"].includes(me.role),
    ],
    [
      "Subscription",
      WalletCards,
      subscriptionsEnabled && ["Finance", "Owner", "Partner"].includes(me.role),
    ],
  ];
  const visible = tabs.filter((x) => x[2]),
    tab = visible.find((x) => x[0] === active)?.[0] || visible[0]?.[0] || "";
  const openTeam = (role?: RecipientRole) => {
    setTeamRole(role);
    select("Team");
  };
  const role = me.role === "Platform" ? "Operator" : me.role;
  const names: Record<string, string> = {
    Overview: "Reporting forms",
    Integration: "Share form",
    Operations: "Support requests",
    Cases:
      (
        {
          Intake: "Inbox",
          Independent: "Independent reviews",
          Investigator: "My investigations",
          External: "Assigned cases",
        } as Record<string, string>
      )[role] || "Cases",
    Feedback: "Surveys",
    Ethics:
      role === "Compliance"
        ? "Review queue"
        : owner
          ? "Ethics"
          : "My ethics tasks",
  };
  const title = names[tab] || tab || "Workspace";
  const selected = me.forms?.find((f: any) => f.slug === me.form)?.name;
  const help =
    tab === "Ethics" && role === "Compliance"
      ? "Review declarations and policy drafts. Your own tasks are separate."
      : tab === "Ethics" && owner
        ? "Prepare policies and training for independent approval."
        : tabHelp[tab];

  return (
    <div className="desk">
      <aside
        className={"rail" + (menu ? " open" : "")}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            showMenu(false);
            document.getElementById("nav-button")?.focus();
          }
        }}
      >
        <Logo href={platform ? o.platform : o.staff} />
        {visible.length > 1 && (
          <button
            type="button"
            id="nav-button"
            className="outline nav-toggle"
            aria-expanded={menu}
            aria-controls="workspace-nav"
            onClick={() => showMenu(!menu)}
          >
            {menu ? <X size={17} /> : <Menu size={17} />}Menu
          </button>
        )}
        <div className="organization">
          <span className="tile">
            <Building2 size={19} />
          </span>
          <div>
            <strong>{me.company || "SpeakUp"}</strong>
            <small>{role} workspace</small>
          </div>
        </div>
        <nav id="workspace-nav" aria-label="Workspace">
          <small className="rail-label">Workspace</small>
          {visible.map(([name, Icon]) => (
            <button
              className="plain"
              aria-current={tab === name ? "page" : undefined}
              key={name}
              onClick={() => {
                if (name === "Team") openTeam();
                else select(name);
              }}
            >
              <Icon size={18} />
              {names[name] || name}
            </button>
          ))}
        </nav>
        <div className="account">
          <div className="profile">
            <span aria-hidden="true">
              {(me.name || "Operator").slice(0, 1).toUpperCase()}
            </span>
            <div>
              <strong>{me.name || "Operator"}</strong>
              <small>{me.site || "Platform"}</small>
            </div>
          </div>
          <button
            className="plain"
            onClick={() =>
              j.run(async () => {
                await api("logout");
                location.assign(here("/"));
              })
            }
          >
            <LogOut size={16} />
            Sign out
          </button>
        </div>
      </aside>
      <main className="desk-body">
        <div className="stack">
          <div className="work-bar">
            <div>
              <span>{me.company || "SpeakUp"}</span>
              <ChevronRight size={14} />
              <strong>{role}</strong>
            </div>
            <div>
              <span className="access-badge">
                <ShieldCheck size={16} />
                {platform
                  ? "Platform access"
                  : role === "CEO"
                    ? "Read-only access"
                    : "Company access"}
              </span>
              <button
                className="outline"
                disabled={j.busy}
                aria-label="Refresh"
                onClick={() =>
                  j.run(async () => {
                    await reload();
                    window.dispatchEvent(new Event("workspace-refresh"));
                  }, "Workspace refreshed.")
                }
              >
                <RefreshCw size={16} className={j.busy ? "spin" : ""} />
                <span>Refresh</span>
              </button>
            </div>
          </div>
          <header className="desk-heading">
            <div>
              <h1 id="work-title" tabIndex={-1}>
                {title}
              </h1>
              {help && (
                <p>
                  {["Readiness", "Integration"].includes(tab) && selected && (
                    <strong>{selected} · </strong>
                  )}
                  {help}
                </p>
              )}
            </div>
          </header>
          {j.feedback}
          {!tab ? (
            <p className="card">
              {role === "Partner"
                ? "Partner services are paused. Contact your company owner about your access."
                : "There are no active tools for your role. Contact your company owner about access."}
            </p>
          ) : tab === "CEO dashboard" ? (
            <CEOOverview summary={me.summary} />
          ) : tab === "Overview" ? (
            <Overview
              me={me}
              select={select}
              busy={j.busy}
              create={() => {
                select("Portal setup");
                startForm(me.form);
              }}
              edit={(slug, destination) =>
                j.run(async () => {
                  await reload(slug);
                  select(destination);
                })
              }
            />
          ) : tab === "Portal setup" ? (
            <Setup
              key={me.form}
              adding={adding}
              me={me}
              reload={reload}
              openTeam={openTeam}
              o={o}
            />
          ) : tab === "Team" ? (
            <Team
              me={me}
              reload={reload}
              initialRole={teamRole}
              onReturn={() => select("Portal setup")}
            />
          ) : tab === "Integration" ? (
            <Integration key={me.form} me={me} />
          ) : tab === "Cases" ? (
            <Cases me={me} reload={reload} />
          ) : (
            <Programs key={tab} tab={tab} me={me} reload={reload} o={o} />
          )}
        </div>
      </main>
    </div>
  );
}
function Register({ o }: { o: Origins }) {
  const mode = useData("email-mode", {}, !!previewRoot);
  const d = useData("plans", {}, subscriptionsEnabled),
    j = useJob(),
    [site, setSite] = useState(""),
    [created, set] = useState<any>();
  if (created)
    return (
      <Login
        o={o}
        initial={created}
        platform={false}
        onLogin={() => location.assign(here("/"))}
      />
    );
  return (
    <AccessLayout kind="company" home={o.market} register>
      <form
        className="card"
        onSubmit={(e) => {
          const values = fd(e);
          j.run(async () => {
            await api("register", { ...values, size: Number(values.size) });
            set(values);
          });
        }}
      >
        <h1>Register your company</h1>
        <p>
          Set up your workspace, then verify your email to start your first
          form.
        </p>
        <h2>Company details</h2>
        <Field name="name" label="Company legal name" />
        <Field
          name="slug"
          label="Company site address"
          value={site}
          onChange={(e: any) => setSite(e.target.value.toLowerCase())}
          placeholder="your-company"
          pattern="[a-z0-9][a-z0-9\-]{1,57}[a-z0-9]"
          minLength={3}
        />
        <small>
          Sign in with <strong>{site || "your-company"}</strong>. Lowercase
          letters, numbers and hyphens only.
        </small>
        <div className="pair">
          <Field name="country" label="Country or jurisdiction" />
          <Field name="industry" label="Industry" />
          <Field name="size" type="number" min={1} label="Employees" />
        </div>
        <Field name="address" label="Registered address" />
        <details>
          <summary>Optional company details</summary>
          <div className="stack">
            {" "}
            <Field name="trading" optional label="Trading name" />
            <Field name="registration" optional label="Registration number" />
            <Field name="website" type="url" optional label="Website" />
          </div>
        </details>
        <h2>Administrator</h2>
        {mode.state}
        {previewRoot && mode.data && (
          <p>
            {mode.data.personal
              ? "Use an inbox you can access. You’ll need an email code to sign in. Gmail, Outlook and company addresses are welcome."
              : "Use an address ending in .invalid. Sign-in codes go to the verified test inbox."}
          </p>
        )}
        <Field name="admin" label="First and last name" />
        <div className="pair">
          <Field
            name="email"
            label={
              mode.data?.personal ? "Administrator email" : "Business email"
            }
            type="email"
          />
          <Field name="phone" type="tel" label="Contact number" />
          <Field
            name="language"
            label="Preferred language"
            options={languages}
          />
          <Field
            name="currency"
            label="Preferred currency"
            options={["USD", "EUR", "GBP", "LKR", "SGD", "AED"]}
          />
        </div>
        {subscriptionsEnabled && d.state}
        {subscriptionsEnabled && d.data && (
          <Field
            name="plan"
            label="Trial plan"
            options={d.data.map((p: any) => ({
              id: p.id,
              name:
                p.id +
                " · $" +
                p.usd +
                "/month · " +
                (p.cap > 1000000 ? "Large teams" : "Up to " + p.cap),
            }))}
          />
        )}
        {j.feedback}
        <Submit busy={j.busy || (subscriptionsEnabled && !d.data)}>
          Register company
        </Submit>
        <a className="link" href={here("/")}>
          Already registered? Sign in
        </a>
      </form>
    </AccessLayout>
  );
}
function Login({ o, platform, initial, onLogin }: any) {
  const [delivery, setDelivery] = useState<string>("");
  const mailpit = delivery === "mailpit";
  const [pending, set] = useState<{ slug: string; email: string } | null>(null),
    [details, remember] = useState(initial),
    [copyStatus, setCopyStatus] = useState(""),
    j = useJob();
  // Only interpolate shell-safe arguments, even if a browser bypasses input validation.
  const command =
    pending &&
    /^[a-z0-9_.+@-]+$/.test(pending.email) &&
    /^[a-z0-9-]+$/.test(pending.slug)
      ? `node scripts/mail.mjs ${pending.email} ${pending.slug}`
      : "node scripts/mail.mjs";
  const [attempt, resetCode] = useState(0);
  const requestCode = async (account: { slug: string; email: string }) => {
    const result = await api("challenge", account);
    if (
      previewRoot &&
      result.delivery !== "resend-test" &&
      (platform || result.delivery !== "email")
    )
      throw new Error("Email sign-in is unavailable. Please try again later.");
    setDelivery(result.delivery);
    remember(account);
    setCopyStatus("");
    set(account);
    resetCode((n) => n + 1);
  };
  return (
    <AccessLayout kind={platform ? "admin" : "company"} home={o.market}>
      <form
        className="card login-card"
        onSubmit={(e) => {
          const v = fd(e);
          j.run(async () => {
            if (!pending) {
              const account = {
                slug: platform ? "platform" : v.slug.trim().toLowerCase(),
                email: v.email.trim().toLowerCase(),
              };
              await requestCode(account);
            } else {
              await api("login", { ...pending, ...v });
              await onLogin();
            }
          });
        }}
      >
        <span className="access-kind">
          <ShieldCheck size={16} />
          Email verification · Step {pending ? 2 : 1} of 2
        </span>
        <h1>
          {pending
            ? "Check your code"
            : platform
              ? "Platform sign in"
              : "Company sign in"}
        </h1>
        {pending ? (
          <>
            {delivery === "email" ? (
              <div className="note">
                <strong>Check your email</strong>
                <p>
                  If this account is active, look for “SpeakUp sign-in code” at{" "}
                  <b style={{ overflowWrap: "anywhere" }}>{pending.email}</b>.
                  Check your spam or junk folder too.
                </p>
              </div>
            ) : delivery === "resend-test" ? (
              <div className="note">
                <strong>Check the verified test inbox</strong>
                <p>
                  Look for “SpeakUp test sign-in code” in your inbox or spam
                  folder.
                </p>
              </div>
            ) : (
              <>
                {mailpit ? (
                  <p>
                    Check the local{" "}
                    <a
                      className="link"
                      href="http://127.0.0.1:48225"
                      rel="noreferrer"
                      target="_blank"
                    >
                      Mailpit inbox
                    </a>{" "}
                    for <strong>{pending.email}</strong> in{" "}
                    <strong>{pending.slug}</strong>. If capture is unavailable,
                    run the command below from the Compose project folder.
                  </p>
                ) : (
                  <p>
                    For <strong>{pending.email}</strong> in{" "}
                    <strong>{pending.slug}</strong>, run this command in
                    PowerShell from the project folder.
                  </p>
                )}
                <div className="note">
                  <code style={{ userSelect: "all", overflowWrap: "anywhere" }}>
                    {mailpit ? "docker compose exec app " + command : command}
                  </code>
                  <div className="flow" style={{ marginTop: 10 }}>
                    <button
                      type="button"
                      className="outline"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(
                            mailpit
                              ? "docker compose exec app " + command
                              : command,
                          );
                          setCopyStatus("Command copied");
                        } catch {
                          setCopyStatus(
                            "Select the command above and copy it manually.",
                          );
                        }
                      }}
                    >
                      Copy command
                    </button>
                    <small role="status">{copyStatus}</small>
                  </div>
                </div>
              </>
            )}
            <p>Enter or paste your eight-digit code within 10 minutes.</p>
            <Field
              key={attempt}
              name="code"
              autoFocus
              label="Verification code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{8}"
              maxLength={8}
              title="Enter the eight digits from the sign-in message"
            />
          </>
        ) : (
          <>
            {initial && (
              <p className="success">
                Company registered. Verify the administrator email to continue.
              </p>
            )}
            <p>
              {platform
                ? "Use your platform operator email."
                : "Use the details from your invitation or company registration."}
            </p>
            {!platform && (
              <>
                <Field
                  name="slug"
                  label="Company site address"
                  placeholder="your-company"
                  autoCapitalize="none"
                  defaultValue={details?.slug}
                />
                <small className="field-hint">
                  For example, enter <strong>acme</strong> for a company link
                  ending in /acme.
                </small>
              </>
            )}
            <Field
              name="email"
              label="Work email"
              placeholder="name@company.com"
              autoComplete="email"
              type="email"
              defaultValue={details?.email}
            />
          </>
        )}
        {j.feedback}
        <Submit busy={j.busy}>{pending ? "Sign in" : "Request code"}</Submit>
        {pending && (
          <div className="row spread">
            <button
              className="plain link"
              type="button"
              disabled={j.busy}
              onClick={() => j.run(async () => set(null))}
            >
              Change details
            </button>
            <button
              className="plain link"
              type="button"
              disabled={j.busy}
              onClick={() =>
                j.run(
                  () => requestCode(pending),
                  "New code requested. Use the most recent code.",
                )
              }
            >
              Resend code
            </button>
          </div>
        )}
        {!platform && !pending && (
          <a className="link" href={here("/register")}>
            Register a company
          </a>
        )}
      </form>
      {!pending && (
        <small>
          {previewRoot
            ? platform
              ? "Use your platform operator address. Codes go to the verified test inbox."
              : "To report a concern or follow up, open your company’s reporting link. No staff sign-in is needed."
            : "Test accounts only. Request a code for sign-in instructions."}
        </small>
      )}
    </AccessLayout>
  );
}
const steps = [
  "Company information",
  "Branding",
  "Regional profile",
  "Organisation",
  "Categories",
  "Intake officers",
  "Independent recipients",
  "Reporting form",
  "Notices and policy",
  "Languages",
  "Preview",
  "Test submission",
  "Publication",
];
function FormChooser({
  me,
  base,
  saveDraft,
  reload,
  dirty,
  disabled,
  startAdding,
}: any) {
  const [adding, show] = useState(!!startAdding);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [custom, customise] = useState(false);
  const job = useJob();
  const busy = disabled || job.busy;
  const switchTo = async (form: string) => {
    if (dirty) await saveDraft();
    await reload(form);
  };
  return (
    <section
      className="card stack form-manager"
      data-draft-changed={dirty || undefined}
    >
      <div className="form-picker">
        <Field
          label="Reporting form"
          optional
          value={me.form}
          disabled={busy}
          onChange={(e: any) => {
            const key = e.target.value;
            void job.run(() => switchTo(key));
          }}
          options={me.forms.map((f: any) => ({
            id: f.slug,
            name:
              f.name +
              " · " +
              (f.version ? "Published" : "Draft") +
              (f.slug ? " / " + f.slug : ""),
          }))}
        />
        <button
          type="button"
          className="outline"
          disabled={busy}
          aria-expanded={adding}
          onClick={() => show(!adding)}
        >
          {adding ? (
            <>
              <X size={16} />
              Cancel
            </>
          ) : (
            <>
              <Plus size={17} />
              New form
            </>
          )}
        </button>
      </div>
      {adding && (
        <form
          className="stack"
          onSubmit={(e) => {
            const data = fd(e);
            void job.run(async () => {
              if (dirty) await saveDraft();
              const created = await api("manage", {
                action: "create-form",
                name,
                slug,
                form: me.form,
                copy: data.copy === "on",
              });
              await reload(created.form);
            });
          }}
        >
          <div className="pair">
            <Field
              name="name"
              label="Form name"
              maxLength={100}
              value={name}
              placeholder="Workplace safety"
              onChange={(e: any) => {
                setName(e.target.value);
                if (!custom)
                  setSlug(
                    e.target.value
                      .toLowerCase()
                      .replace(/[^a-z0-9]+/g, "-")
                      .slice(0, 59)
                      .replace(/^-|-$/g, ""),
                  );
              }}
            />
            <Field
              name="slug"
              label="Link address"
              minLength={3}
              maxLength={59}
              pattern="[a-z0-9][a-z0-9\-]{1,57}[a-z0-9]"
              placeholder="workplace-safety"
              value={slug}
              onChange={(e: any) => {
                customise(true);
                setSlug(e.target.value.toLowerCase());
              }}
            />
          </div>
          <small>
            Use 3–59 lowercase letters, numbers or hyphens. This address stays
            the same after publication.
          </small>
          <small className="form-address">
            {new URL(base).pathname}/form/{slug || "your-form"}
          </small>
          <Check name="copy">
            Copy the current form’s questions and settings
          </Check>
          <p>
            Each form has its own draft, test and published link. Your company
            team handles reports across all forms.
          </p>
          <div>
            <Submit busy={busy}>Create form</Submit>
          </div>
        </form>
      )}
      {job.feedback}
    </section>
  );
}
function Setup({ me, reload, openTeam, o, adding }: any) {
  const base = o.portal + "/" + me.site;
  const publicLink = base + (me.form ? "/form/" + me.form : "");
  const [sample, selectCategory] = useState("");
  const [previewMode, setPreviewMode] = useState("Anonymous");
  const w = me.workspace,
    [step, to] = useState<number>(w.step),
    [draft, set] = useState<any>(w.draft),
    [saved, markSaved] = useState(w.draft),
    j = useJob();
  const field = (name: string, label: string, props: any = {}) => (
    <Field
      {...props}
      label={label}
      name={name}
      value={draft[name]}
      onChange={(e: any) =>
        set({
          ...draft,
          [name]:
            e.target.type === "number"
              ? Number(e.target.value)
              : e.target.value,
        })
      }
    />
  );
  const save = async (next: number) => {
    const clean = {
      ...draft,
      fields: (draft.fields || []).map((f: any) => ({
        ...f,
        label: f.label.trim(),
        options: f.options.map((s: string) => s.trim()).filter(Boolean),
      })),
      categories: draft.categories.map((x: string) => x.trim()).filter(Boolean),
    };
    clean.independent = clean.independent.filter((x: string) =>
      clean.categories.includes(x),
    );
    if (
      clean.fields.some(
        (f: any) => f.category && !clean.categories.includes(f.category),
      )
    )
      throw Object.assign(
        new Error(
          "This category is used by a question. Restore it, then update the question in step 8 first.",
        ),
        { status: 400 },
      );
    if (
      clean.fields.some(
        (f: any) =>
          !f.label ||
          (f.kind === "Dropdown" &&
            (f.options.length < 2 ||
              f.options.length > 25 ||
              f.options.some((v: string) => v.length > 100) ||
              new Set(f.options).size !== f.options.length)),
      )
    )
      throw Object.assign(
        new Error(
          "Check every question label. Dropdowns need 2 to 25 distinct choices of up to 100 characters.",
        ),
        { status: 400 },
      );
    await api("manage", {
      action: "save",
      form: me.form,
      draft: clean,
      step: next,
    });
    set(clean);
    markSaved(clean);
    to(next);
    await reload();
  };
  const role = step === 6 ? "Intake" : "Independent";
  const category = draft.categories.includes(sample)
    ? sample
    : draft.categories[0];
  const status = publicationChecks(me.members, w.draft, w.tested);
  const requirements = [
    {
      label: "Intake officer",
      state: status.intake,
      action: "Manage intake",
      go: () => openTeam("Intake"),
    },
    {
      label: "Independent recipient",
      state: status.independent,
      action: "Manage independent",
      go: () => openTeam("Independent"),
    },
    {
      label: "Notices and policy",
      state: status.missingNotices.length ? "Incomplete" : "Complete",
      action: "Go to step 9",
      go: () => j.run(() => save(9)),
    },
    {
      label: "Test report for this draft",
      state: w.tested ? "Complete" : "Required",
      action: "Go to step 12",
      go: () => j.run(() => save(12)),
    },
  ];
  const canTest =
    !status.missingNotices.length &&
    (status.intake === "Verified" || status.independent === "Verified");
  return (
    <>
      <FormChooser
        me={me}
        startAdding={adding === me.form}
        base={base}
        reload={reload}
        saveDraft={() => save(step)}
        dirty={JSON.stringify(saved) !== JSON.stringify(draft)}
        disabled={j.busy}
      />
      <div className="card">
        <div className="flow">
          <span className={w.version ? "tag live" : "tag draft"}>
            {w.version ? "Published · v" + w.version : "Draft"}
          </span>
          {!!w.version && (
            <a
              className="link"
              href={publicLink}
              rel="noreferrer"
              target="_blank"
            >
              Open reporting website <ExternalLink size={14} />
            </a>
          )}
        </div>
        <div className="setup-groups" role="group" aria-label="Setup sections">
          {["Company", "Recipients", "Form content", "Publish"].map(
            (name, i) => {
              const from = [1, 5, 8, 11][i],
                last = [4, 7, 10, 13][i];
              return (
                <button
                  key={name}
                  className="plain"
                  aria-current={
                    step >= from && step <= last ? "step" : undefined
                  }
                  disabled={j.busy}
                  onClick={() => j.run(() => save(from))}
                >
                  <small>
                    Steps {from}–{last}
                  </small>
                  {name}
                </button>
              );
            },
          )}
        </div>
        {step < 6 && !status.routesReady && (
          <div className="flow spread route-prompt">
            <span>
              Before publication, verify both an Intake officer and an
              Independent recipient.
            </span>
            <button
              className="plain link"
              disabled={j.busy}
              onClick={() =>
                j.run(() => save(status.intake === "Verified" ? 7 : 6))
              }
            >
              Set up recipients <ArrowRight size={15} />
            </button>
          </div>
        )}
        <Field
          label={"Step " + step + " of 13"}
          options={steps.map((name, i) => ({
            name: i + 1 + ". " + name,
            id: i + 1,
          }))}
          value={step}
          onChange={(e: any) => {
            const next = Number(e.target.value);
            j.run(() => save(next));
          }}
        />
        {step === 1 && (
          <>
            <h2>{w.name}</h2>
            <p>
              {w.country} · {w.size} employees
              {subscriptionsEnabled ? " · " + w.plan : ""}
            </p>
            <p>
              <span className="form-address">
                {new URL(publicLink).pathname}
              </span>
            </p>
          </>
        )}
        {step === 2 && (
          <>
            {field("color", "Brand colour", { type: "color" })}
            {field("welcome", "Welcome message")}
            <Field
              label="Logo · PNG or JPEG under 70 KB"
              type="file"
              optional
              accept="image/png,image/jpeg"
              onChange={(e: any) => {
                const f = e.target.files[0];
                if (!f) return;
                if (f.size > 70000) {
                  alert("Choose a smaller image.");
                  return;
                }
                const r = new FileReader();
                r.onload = () => set({ ...draft, logo: r.result });
                r.readAsDataURL(f);
              }}
            />
            {draft.logo && (
              <>
                <img src={draft.logo} className="logoimg" alt="Company" />
                <button
                  className="plain"
                  onClick={() => set({ ...draft, logo: "" })}
                >
                  Remove draft logo
                </button>
              </>
            )}
            <Check
              checked={draft.brand}
              onChange={() => set({ ...draft, brand: !draft.brand })}
            >
              Show Powered by SpeakUp
            </Check>
          </>
        )}
        {step === 3 && (
          <>
            <p>
              {w.country} · Internal targets start at submission. Statutory
              profiles are disabled pending legal review.
            </p>
            {field("zone", "Time zone", {
              options: ["UTC", ...Intl.supportedValuesOf("timeZone")],
            })}
            {field("days", "Acknowledgement target in days", {
              type: "number",
            })}
            {field("months", "Feedback target in calendar months", {
              type: "number",
            })}
          </>
        )}
        {step === 4 &&
          field(
            "units",
            "Locations, departments and subsidiaries for internal reference",
            { area: true },
          )}
        {step === 5 && (
          <>
            <Field
              area
              rows={10}
              label="Categories · one per line"
              value={draft.categories.join("\n")}
              onChange={(e: any) =>
                set({ ...draft, categories: e.target.value.split("\n") })
              }
            />
            <strong>Route directly to independent reviewers</strong>
            {draft.categories.map(
              (x: string, i: number) =>
                x && (
                  <Check
                    key={i}
                    disabled={x === "Retaliation"}
                    checked={
                      x === "Retaliation" || draft.independent.includes(x)
                    }
                    onChange={() =>
                      set({
                        ...draft,
                        independent: draft.independent.includes(x)
                          ? draft.independent.filter((a: string) => a !== x)
                          : [...draft.independent, x],
                      })
                    }
                  >
                    {x}
                  </Check>
                ),
            )}
          </>
        )}
        {[6, 7].includes(step) && (
          <>
            <p>
              Add a member with the {role} role. They must sign in once to be
              verified. Two officers per route allow independent decision
              review.
            </p>
            {me.members
              .filter((u: any) => u.role === role && u.active && !u.reserve)
              .map((u: any) => (
                <strong key={u.id}>
                  {u.name} · {u.verified ? "Verified" : "Pending"}
                </strong>
              ))}
            <button
              className="outline"
              onClick={() =>
                j.run(async () => {
                  await save(step);
                  openTeam(role);
                })
              }
            >
              Manage team
            </button>
          </>
        )}
        {step === 8 && (
          <>
            {field("instructions", "Reporting instructions", { area: true })}
            {field("question", "Optional additional question")}
            <Builder
              fields={draft.fields}
              categories={draft.categories}
              update={(fields) => set({ ...draft, fields })}
            />
          </>
        )}
        {step === 9 && (
          <>
            {field("privacy", "Privacy notice", { area: true })}
            {field("policy", "Whistleblowing policy", { area: true })}
            {field("external", "External reporting information", {
              area: true,
            })}
          </>
        )}
        {step === 10 && (
          <>
            <p>
              Choose languages for core reporting labels. Guidance and company
              content remain in their original language.
            </p>
            {languages.map((x) => (
              <Check
                key={x.id}
                checked={draft.languages.includes(x.id)}
                onChange={() =>
                  set({
                    ...draft,
                    languages: draft.languages.includes(x.id)
                      ? draft.languages.filter((l: string) => l !== x.id)
                      : [...draft.languages, x.id],
                  })
                }
              >
                {x.name}
              </Check>
            ))}
          </>
        )}
        {step === 11 && (
          <section
            className="card"
            style={{ borderTop: "5px solid " + draft.color }}
          >
            {draft.logo && (
              <img className="logoimg" src={draft.logo} alt="Company" />
            )}
            <strong>{w.name}</strong>
            <h2>{draft.welcome}</h2>
            <p>{draft.instructions}</p>
            <Field
              label="Preview category"
              options={draft.categories}
              value={category}
              onChange={(e: any) => selectCategory(e.target.value)}
            />
            <Field
              label="Preview mode"
              options={["Anonymous", "Confidential", "Identified"]}
              value={previewMode}
              onChange={(e: any) => setPreviewMode(e.target.value)}
            />
            <p>{draft.question}</p>
            <Questions
              fields={draft.fields}
              category={category}
              anonymous={previewMode === "Anonymous"}
            />
            <p>{draft.privacy}</p>
            <p>{draft.policy}</p>
            <p>{draft.external}</p>
          </section>
        )}
        {(step === 13 || (step === 12 && !canTest)) && (
          <section className="stack" aria-label="Publication checklist">
            <h2>
              {step === 13
                ? "Publication checklist"
                : "Before submitting a test"}
            </h2>
            <div className="setup-checks">
              {requirements.slice(0, step === 13 ? 4 : 3).map((item) => {
                const ok = ["Complete", "Verified"].includes(item.state);
                const Icon = ok ? CircleCheck : CircleDashed;
                return (
                  <div key={item.label} className="flow spread setup-item">
                    <div className="flow">
                      <Icon
                        aria-hidden
                        size={19}
                        color={ok ? "#147358" : "#726684"}
                      />
                      <strong>{item.label}</strong>
                      <span className={ok ? "tag done" : "tag"}>
                        {item.state}
                      </span>
                    </div>
                    {!ok && (
                      <button
                        type="button"
                        className="outline"
                        disabled={j.busy}
                        onClick={item.go}
                      >
                        {item.action}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
            {!status.routesReady && (
              <p>
                Each recipient must sign in with their own email. Check Team for
                the verification steps, then select Refresh here.
              </p>
            )}
            {!!status.missingNotices.length && (
              <p>
                Complete these fields in step 9:{" "}
                {status.missingNotices.join(", ")}.
              </p>
            )}
            {step === 13 && !w.tested && (
              <p>
                Submit a fictional test report in step 12 after completing the
                setup. Editing the draft requires another test.
              </p>
            )}
            {step === 13 && status.ready && (
              <p className="success">
                Both recipients are verified and this draft has been tested.
              </p>
            )}
          </section>
        )}
        {step === 12 && canTest && (
          <form
            onSubmit={(e) => {
              const d = fd(e);
              j.run(async () => {
                await save(12);
                await api("test", {
                  ...d,
                  form: me.form,
                  answers: selectedAnswers(d),
                  secret: keygen(),
                  mode: "Anonymous",
                });
                await reload();
              }, "Test submitted to the test inbox.");
            }}
          >
            <p>
              Use a fictional concern. Test reports stay out of live statistics.
            </p>
            <Field
              name="category"
              label="Test category"
              options={draft.categories}
              value={category}
              onChange={(e: any) => selectCategory(e.target.value)}
            />
            <Field area name="description" label="Test description" />
            <Questions fields={draft.fields} category={category} />
            <Submit busy={j.busy}>Submit test</Submit>
          </form>
        )}
        {step === 13 && (
          <button
            disabled={j.busy || !status.ready}
            className="publish-action"
            onClick={() =>
              confirm("Publish this tested form at its reporting link?") &&
              j.run(async () => {
                await api("manage", { action: "publish", form: me.form });
                await reload();
              }, "Form published.")
            }
          >
            <Send size={16} />
            Publish website
          </button>
        )}
        {j.feedback}
        <div className="flow step-actions">
          {step > 1 && (
            <button
              className="outline"
              onClick={() => j.run(() => save(step - 1))}
            >
              <ArrowLeft size={16} />
              Back
            </button>
          )}
          <button
            className="outline"
            disabled={j.busy}
            onClick={() => j.run(() => save(step), "Draft saved.")}
          >
            <Save size={16} />
            Save draft
          </button>
          {step < 13 && (
            <button
              disabled={j.busy}
              onClick={() => j.run(() => save(step + 1))}
            >
              Save and continue
              <ArrowRight size={16} />
            </button>
          )}
        </div>
      </div>
    </>
  );
}
export function Integration({ me, id, title }: any) {
  const d = useData("qr", { id, form: id ? undefined : me.form }),
    j = useJob();
  if (!d.data) return d.state;
  const { url, image } = d.data;
  return (
    <div className="card sharing">
      <h2>
        {title ? "Share questionnaire" : me.workspace?.formName || me.company}
      </h2>
      <p>
        {title
          ? "Everyone uses the same link or QR code."
          : "Raise a concern or follow up in your confidential mailbox."}
      </p>
      <img
        className="qr"
        src={image}
        alt={title ? "Survey QR code" : "QR code for the independent website"}
      />
      <a className="link" href={url} target="_blank" rel="noreferrer">
        {new URL(url).pathname}
      </a>
      <div className="flow">
        <button
          onClick={() =>
            j.run(() => navigator.clipboard.writeText(url), "Copied.")
          }
        >
          <Copy size={16} />
          Copy URL
        </button>
        <a download="speakup.png" href={image} className="btn outline">
          <Download size={16} />
          Download QR
        </a>
        <button className="outline" onClick={() => window.print()}>
          <Printer size={16} />
          Print poster
        </button>
      </div>
      {j.feedback}
      {!id && (
        <details>
          <summary>Website links and awareness email</summary>
          <p>Copy an HTML link to add to your website or intranet.</p>
          <div className="stack">
            {["Website", "Button", "Footer", "Intranet"].map((name, i) => {
              const caption = [
                "Report a concern",
                "Speak up",
                "Whistleblowing",
                "Confidential reporting",
              ][i];
              const markup =
                '<a href="' +
                url +
                '" rel="noreferrer noopener" referrerpolicy="no-referrer" target="_blank"' +
                (i === 1
                  ? ' style="background:#5134c0;color:white;padding:12px"'
                  : "") +
                ">" +
                caption +
                "</a>";
              return (
                <div key={name} className="flow spread">
                  <span>
                    <strong>{name}</strong> · {caption}
                  </span>
                  <button
                    type="button"
                    className="outline"
                    disabled={j.busy}
                    onClick={() =>
                      j.run(
                        () => navigator.clipboard.writeText(markup),
                        name + " HTML copied.",
                      )
                    }
                  >
                    <Copy size={16} />
                    Copy {name.toLowerCase()} HTML
                  </button>
                </div>
              );
            })}
          </div>
          <h3>Employee email</h3>
          <p>
            Please use{" "}
            <a className="link" href={url} target="_blank" rel="noreferrer">
              the reporting form
            </a>{" "}
            to raise a concern or request a confidential meeting. Use a safe
            device and keep your private mailbox details somewhere secure.
          </p>
          <button
            className="outline"
            type="button"
            disabled={j.busy}
            onClick={() =>
              j.run(
                () =>
                  navigator.clipboard.writeText(
                    "Please use " +
                      url +
                      " to raise a concern or request a confidential meeting. Use a safe device and keep your private mailbox details somewhere secure.",
                  ),
                "Email text copied.",
              )
            }
          >
            <Copy size={16} />
            Copy email text
          </button>
        </details>
      )}
    </div>
  );
}
