"use client";

import {
  CircleCheckBig,
  Download,
  MailCheck,
  ClipboardList,
  KeyRound,
  Send,
  Settings2,
  ShieldCheck,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  download,
  api,
  Check,
  csv,
  date,
  Field,
  fd,
  Submit,
  useData,
  useJob,
} from "./ui";
import { Integration } from "./staff";
const templates = {
  Survey: [
    "I feel safe raising concerns.",
    "I know where to report misconduct.",
    "My team treats people fairly.",
    "I feel supported at work.",
  ],
  Exit: [
    "My reason for leaving was addressed before departure.",
    "Pay and benefits were fair.",
    "I had opportunities to advance.",
    "Management listened to concerns.",
    "My supervisor treated me fairly.",
    "My workload was sustainable.",
    "The culture was inclusive.",
    "My contributions were recognised.",
    "Communication was clear.",
    "My wellbeing was supported.",
    "Harassment concerns were handled responsibly.",
    "Discrimination was addressed.",
    "Policies were applied fairly.",
    "I would recommend this employer.",
    "I had opportunities to suggest improvements.",
  ],
};
import { subscriptionsEnabled } from "../shared/features";
export function Programs({ tab, me, reload }: any) {
  if (tab === "Readiness") return <Readiness form={me.form} />;
  if (tab === "Operations") return <Operations me={me} reload={reload} />;
  if (tab === "Feedback") return <Feedback me={me} />;
  if (subscriptionsEnabled && tab === "Subscription")
    return <Billing me={me} />;
  return <Ethics me={me} />;
}
function Readiness({ form }: { form: string }) {
  const d = useData("readiness", { form }),
    j = useJob();
  if (!d.data) return d.state;
  return (
    <>
      <section className="card">
        <h2>Setup checks · {d.data.score}%</h2>
        <progress
          className="readiness-meter"
          aria-label="Setup checks"
          max={100}
          value={d.data.score}
        />
        <p>
          This score measures channel setup only. It provides no legal
          assurance.
        </p>
        {d.data.checks.map(([label, ready]: [string, boolean]) => (
          <div className="readiness-row" key={label}>
            <span>{label}</span>
            <span className={ready ? "tag live" : "tag draft"}>
              {ready ? "Ready" : "Review"}
            </span>
          </div>
        ))}
        <button
          onClick={() =>
            j.run(async () =>
              download(
                "configuration-evidence.json",
                JSON.stringify(
                  await api("readiness", { form, export: true }),
                  null,
                  2,
                ),
                "application/json",
              ),
            )
          }
        >
          <Download size={16} />
          Download configuration evidence
        </button>
        {j.feedback}
      </section>
      <section className="card">
        <h2>Regional sources</h2>
        <p>
          {d.data.country} · All statutory rules remain inactive pending
          professional review.
        </p>
        {d.data.profiles.map((p: any) => (
          <a
            key={p.id}
            className="link"
            rel="noreferrer"
            target="_blank"
            href={p.source}
          >
            {p.jurisdiction} · {p.review} v{p.version}
          </a>
        ))}
      </section>
    </>
  );
}
function Feedback({ me }: any) {
  const [building, build] = useState(false);
  const [sharing, share] = useState("");
  const [surveyFilter, filterSurvey] = useState("All");
  const [limited, limit] = useState(false);
  const [batch, show] = useState<{ id: string; codes: string[] } | null>(null);
  const codePanel = useRef<HTMLDivElement>(null);
  const [minimum, setMinimum] = useState("5");
  const [quantity, setQuantity] = useState("10");
  const [drafts, setDrafts] = useState({
    Survey: templates.Survey.join("\n"),
    Exit: templates.Exit.join("\n"),
  });
  useEffect(() => {
    if (!batch) return;
    codePanel.current?.focus({ preventScroll: true });
    codePanel.current?.scrollIntoView({ block: "center" });
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [batch]);
  const d = useData("campaigns"),
    j = useJob(),
    [type, set] = useState<"Survey" | "Exit">("Survey");
  const questions = drafts[type]
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const badQuestions =
    questions.length < 1 ||
    questions.length > 30 ||
    questions.some((q) => q.length > 240);
  const shortBatch = limited && Number(quantity) < Number(minimum);
  return (
    <>
      {d.state}
      {batch && (
        <div className="card batch-save" tabIndex={-1} ref={codePanel}>
          <h2>
            <KeyRound size={19} />
            Save the participation codes
          </h2>
          <p>
            Download this file now. Each line is one 32-character code for one
            person. You can’t recover the list after leaving this page.
          </p>
          <p>
            Share the survey link with everyone. Shuffle printed codes and let
            each person draw one without recording who received it.
          </p>
          <div className="flow">
            <button
              onClick={() =>
                download("codes-" + batch.id + ".txt", batch.codes.join("\n"))
              }
            >
              <Download size={16} />
              Download {batch.codes.length} codes
            </button>
            <button
              className="outline"
              onClick={() =>
                confirm("Clear the only copy on this page?") && show(null)
              }
            >
              Clear codes
            </button>
          </div>
        </div>
      )}
      {!(d.data && (building || !d.data.length)) && j.feedback}
      {!!d.data?.length && (
        <div className="work-action">
          <div className="segments" role="group" aria-label="Survey status">
            {["All", "Open", "Closed"].map((name) => (
              <button
                aria-pressed={surveyFilter === name}
                key={name}
                onClick={() => filterSurvey(name)}
              >
                {name}
              </button>
            ))}
          </div>
          <button
            className={building ? "outline" : ""}
            disabled={!!batch || j.busy}
            aria-expanded={building}
            onClick={() => build(!building)}
          >
            {building ? "Cancel" : "New survey"}
          </button>
        </div>
      )}
      {d.data && (building || !d.data.length) && (
        <form
          className="card survey-builder"
          onSubmit={(e) => {
            const v = fd(e),
              f = e.currentTarget;
            if (badQuestions || shortBatch || batch) return;
            if (
              !confirm(
                "Publish this anonymous questionnaire? Results cannot be released until closure.",
              )
            )
              return;
            j.run(async () => {
              const issued = await api("campaigns", {
                action: "create",
                title: v.title,
                type,
                minimum: Number(v.minimum),
                quantity: limited ? Number(v.quantity) : 0,
                questions,
              });
              if (issued.codes) show(issued);
              share(issued.id);
              f.reset();
              setMinimum("5");
              setQuantity("10");
              setDrafts({
                Survey: templates.Survey.join("\n"),
                Exit: templates.Exit.join("\n"),
              });
              limit(false);
              await d.reload();
              build(false);
              filterSurvey("All");
              set("Survey");
            }, "Campaign published.");
          }}
        >
          <div className="builder-grid">
            <section className="stack">
              <h2>
                <ClipboardList size={20} />
                New questionnaire
              </h2>
              <div className="builder-meta">
                <Field
                  label="Template"
                  options={["Survey", "Exit"]}
                  value={type}
                  onChange={(e: any) => set(e.target.value)}
                />
                <Field
                  name="title"
                  label="Title"
                  placeholder="Employee satisfaction"
                  maxLength={100}
                />
              </div>
              <label>
                Statements · one per line
                <textarea
                  name="questions"
                  rows={8}
                  required
                  value={drafts[type]}
                  onChange={(e) =>
                    setDrafts({ ...drafts, [type]: e.target.value })
                  }
                />
              </label>
              <div className="flow spread survey-count">
                <small>
                  Rated from 1 (strongly disagree) to 5 (strongly agree).
                </small>
                <small>{questions.length} / 30</small>
              </div>
              {badQuestions && (
                <p role="alert" className="survey-error">
                  Enter 1–30 statements with up to 240 characters each.
                </p>
              )}
            </section>
            <section className="stack builder-options">
              <h2>
                <Settings2 size={20} />
                Participation
              </h2>
              <Field
                name="minimum"
                type="number"
                label="Minimum responses for release"
                min={5}
                max={limited ? 2000 : 10000}
                value={minimum}
                onChange={(e: any) => setMinimum(e.target.value)}
                aria-describedby="minimum-hint"
              />
              <small id="minimum-hint">
                Only group averages are released after closure. Below this
                minimum, results stay hidden.
              </small>
              <div className="code-setting">
                <Check checked={limited} onChange={() => limit(!limited)}>
                  Require an anonymous single-use code
                </Check>
                {limited ? (
                  <>
                    <Field
                      name="quantity"
                      type="number"
                      label="Number of participation codes"
                      min={Math.max(5, Number(minimum))}
                      max={2000}
                      value={quantity}
                      onChange={(e: any) => setQuantity(e.target.value)}
                      aria-describedby="quantity-hint"
                    />
                    <small id="quantity-hint">
                      One unique code per person. Download the list after
                      publishing and distribute the codes yourself.
                    </small>
                    {shortBatch && (
                      <p role="alert" className="survey-error">
                        Issue at least {minimum} codes so the survey can reach
                        its minimum.
                      </p>
                    )}
                  </>
                ) : (
                  <small>
                    Anyone with the link can respond without a code. Repeat
                    responses are possible.
                  </small>
                )}
              </div>
            </section>
          </div>
          {j.feedback}
          <div className="builder-submit">
            <span>
              <ShieldCheck size={17} />
              {batch
                ? "Save and clear your last code list to publish again."
                : "No names or emails collected. Share the link or QR code."}
            </span>
            <button
              type="submit"
              disabled={j.busy || !!batch || badQuestions || shortBatch}
            >
              <Send size={16} />
              Publish questionnaire
            </button>
          </div>
        </form>
      )}
      {d.data
        ?.filter(
          (c: any) =>
            surveyFilter === "All" ||
            (surveyFilter === "Closed" ? !!c.closed : !c.closed),
        )
        .sort((a: any, b: any) => Number(!!a.closed) - Number(!!b.closed))
        .map((c: any) => (
          <section key={c.id} className="card campaign">
            <div className="flow spread">
              <h2>
                {c.title} · {c.type}
              </h2>
              <span className={c.closed ? "tag inactive" : "tag live"}>
                {c.closed ? "Closed" : "Accepting responses"}
              </span>
            </div>
            {c.closed ? (
              c.results ? (
                <>
                  <p>Closed · {c.count} submissions</p>
                  {c.questions.map((q: string, i: number) => (
                    <div key={i} className="survey-result">
                      <span>{q}</span> <strong>{c.results[i]} / 5</strong>
                      <progress
                        value={c.results[i]}
                        max={5}
                        className="readiness-meter"
                        aria-label={q}
                      />
                    </div>
                  ))}
                  <button
                    onClick={() =>
                      csv(
                        "feedback",
                        c.questions.map((question: string, i: number) => ({
                          question,
                          average: c.results[i],
                        })),
                      )
                    }
                  >
                    <Download size={16} />
                    Export averages
                  </button>
                </>
              ) : (
                <p>Closed. Results suppressed below {c.minimum} responses.</p>
              )
            ) : (
              <>
                <p>
                  {c.codesRequired
                    ? "Single-use code required"
                    : "Open link · repeat responses possible"}{" "}
                  · Minimum {c.minimum} responses
                </p>
                <div className="flow spread">
                  <button
                    className="outline"
                    aria-expanded={sharing === c.id}
                    onClick={() => share(sharing === c.id ? "" : c.id)}
                  >
                    <Send size={15} />
                    {sharing === c.id
                      ? "Hide link and QR code"
                      : "Share survey"}
                  </button>
                  <button
                    className="danger"
                    disabled={j.busy || batch?.id === c.id}
                    onClick={() =>
                      confirm(
                        "Permanently close this questionnaire? Results below " +
                          c.minimum +
                          " responses will stay hidden.",
                      ) &&
                      j.run(async () => {
                        await api("campaigns", { id: c.id, action: "close" });
                        if (batch?.id === c.id) show(null);
                        await d.reload();
                      })
                    }
                  >
                    Close campaign
                  </button>
                </div>
                {sharing === c.id && (
                  <Integration me={me} id={c.id} title={c.title} />
                )}
              </>
            )}
          </section>
        ))}
      {!!d.data?.length &&
        surveyFilter !== "All" &&
        !d.data.some((c: any) =>
          surveyFilter === "Closed" ? !!c.closed : !c.closed,
        ) && (
          <section className="card empty-state">
            No {surveyFilter.toLowerCase()} surveys.
          </section>
        )}
    </>
  );
}
function Billing({ me }: any) {
  const d = useData("billing"),
    j = useJob();
  const [months, term] = useState(1);
  const [stripeStatus, showStatus] = useState("");
  const stripeAction = (action: "checkout" | "refresh", id: string) =>
    j.run(async () => {
      showStatus("");
      const result = await api("billing", { action, id });
      if (
        result.url &&
        new URL(result.url).origin === "https://checkout.stripe.com"
      ) {
        window.location.assign(result.url);
        return;
      }
      await d.reload();
      showStatus(
        result.status === "paid"
          ? "Stripe verified this test payment."
          : result.status === "expired"
            ? "Checkout expired. Cancel this invoice and issue another."
            : "Test payment pending. Check again after completing Stripe Checkout.",
      );
    });
  const pending = d.data?.invoices?.some((i: any) =>
    ["Open", "Failed"].includes(i.state),
  );
  return (
    <>
      {d.state}
      {d.data && (
        <div className="card">
          <h2>
            {d.data.plan} · {d.data.size} employees
          </h2>
          <p>
            {d.data.validUntil
              ? "Prepaid through " + date(d.data.validUntil)
              : "Trial ends " + date(d.data.trialEnds)}{" "}
            · {d.data.status}. No automatic charges. Reporting remains open
            after expiry.
          </p>
          <button
            type="button"
            className="outline"
            disabled={j.busy || d.busy}
            onClick={() => j.run(d.reload, "Billing status refreshed.")}
          >
            Refresh billing status
          </button>
          {me.role !== "Partner" && (
            <>
              <p>
                {d.data.sandbox
                  ? "Stripe sandbox only. Use Stripe test cards and fictional details. After returning, open Billing and select Check Stripe payment."
                  : "Local billing exercise only. Use fictional transfers."}{" "}
                All amounts are in USD and exclude tax. No money is collected.
              </p>
              <Field
                label="Invoice term"
                value={months}
                options={[
                  { id: 1, name: "Monthly" },
                  { id: 12, name: "Annual" },
                ]}
                onChange={(e: any) => term(Number(e.target.value))}
              />
            </>
          )}
          {j.feedback}
          {d.data.plans.map((p: any) => (
            <div className="flow" key={p.id}>
              <strong>{p.id}</strong> USD {p.usd} / month{" "}
              {me.role !== "Partner" &&
                !pending &&
                d.data.status === "Trial" &&
                d.data.plan !== p.id &&
                p.cap >= d.data.size && (
                  <button
                    disabled={j.busy}
                    onClick={() =>
                      confirm("Change trial plan?") &&
                      j.run(async () => {
                        await api("billing", { action: "change", plan: p.id });
                        await d.reload();
                      })
                    }
                  >
                    Select {p.id}
                  </button>
                )}
              {me.role !== "Partner" &&
                !pending &&
                p.cap >= d.data.size &&
                p.usd > 0 &&
                (d.data.status !== "Active" || p.id === d.data.plan) && (
                  <button
                    className="outline"
                    disabled={j.busy}
                    onClick={() => {
                      if (
                        confirm(
                          "Issue a local " +
                            months +
                            "-month invoice for USD " +
                            p.usd * months +
                            "?",
                        )
                      )
                        j.run(async () => {
                          await api("billing", {
                            action: "issue",
                            plan: p.id,
                            months,
                            amount: p.usd * months * 100,
                          });
                          await d.reload();
                        }, "Local invoice issued.");
                    }}
                  >
                    Invoice {p.id} · USD {p.usd * months}
                  </button>
                )}
            </div>
          ))}
          {d.data.invoices?.length > 0 && <h3>Billing history</h3>}
          {stripeStatus && <p role="status">{stripeStatus}</p>}
          {d.data.invoices?.map((i: any) => (
            <section key={i.id} className="note stack">
              <strong>
                {i.plan} · {i.months} months · USD {(i.amount / 100).toFixed(2)}{" "}
                · {i.state}
              </strong>
              <span>
                Invoice {i.id} · {date(i.created)}
              </span>
              {["Open", "Failed"].includes(i.state) && !i.checkoutStarted && (
                <p>
                  For fictional transfer verification, give the platform
                  operator this invoice number, company site {me.site} and
                  total. No real funds should be sent.
                </p>
              )}
              <div className="flow">
                {d.data.sandbox && ["Open", "Failed"].includes(i.state) && (
                  <>
                    <button
                      disabled={j.busy}
                      onClick={() => stripeAction("checkout", i.id)}
                    >
                      {i.checkoutStarted
                        ? "Resume Stripe sandbox"
                        : "Pay in Stripe sandbox"}
                    </button>
                    {i.checkoutStarted && (
                      <button
                        className="outline"
                        disabled={j.busy}
                        onClick={() => stripeAction("refresh", i.id)}
                      >
                        Check Stripe payment
                      </button>
                    )}
                  </>
                )}
                <button
                  className="outline"
                  onClick={() =>
                    download(
                      "billing-" + i.id + ".txt",
                      [
                        "LOCAL EXERCISE ONLY",
                        i.paid ? "Receipt" : "Invoice",
                        me.company,
                        me.site,
                        i.id,
                        i.created,
                        i.plan + " · " + i.months + " months",
                        "USD " + (i.amount / 100).toFixed(2),
                        i.state,
                        i.paid,
                        i.validUntil,
                      ]
                        .filter(Boolean)
                        .join("\n"),
                    )
                  }
                >
                  {i.paid ? "Download receipt" : "Download invoice"}
                </button>
                {["Open", "Failed"].includes(i.state) && (
                  <button
                    className="danger"
                    disabled={j.busy}
                    onClick={() =>
                      confirm("Cancel this outstanding invoice?") &&
                      j.run(async () => {
                        await api("billing", { action: "cancel", id: i.id });
                        await d.reload();
                      }, "Invoice cancelled.")
                    }
                  >
                    Cancel invoice
                  </button>
                )}
              </div>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
function Operations({ me, reload }: any) {
  const j = useJob();
  const [scope, filter] = useState("All");
  const list = me.requests
    .filter((r: any) => scope === "All" || r.state === scope)
    .sort(
      (a: any, b: any) => Number(b.state === "New") - Number(a.state === "New"),
    );
  return (
    <>
      <div className="work-grid">
        <div className="work-list">
          {j.feedback}
          <div className="card">
            <div className="segments" role="group" aria-label="Enquiry status">
              {["All", "New", "Resolved"].map((name) => (
                <button
                  key={name}
                  aria-pressed={scope === name}
                  onClick={() => filter(name)}
                >
                  {name} (
                  {name === "All"
                    ? me.requests.length
                    : me.requests.filter((r: any) => r.state === name).length}
                  )
                </button>
              ))}
            </div>
            {!list.length && (
              <div className="empty-state">
                <span className="tile">
                  <MailCheck size={21} />
                </span>
                <p>No enquiries yet.</p>
              </div>
            )}
            {list.map((r: any) => (
              <section className="enquiry" key={r.id}>
                <strong>
                  {r.kind} · {r.state}
                </strong>
                <p>
                  {r.name} · {r.email}
                </p>
                <p>{r.message}</p>
                {r.state === "New" && (
                  <button
                    onClick={() =>
                      confirm("Mark this enquiry as resolved?") &&
                      j.run(async () => {
                        await api("resolve", { id: r.id });
                        await reload();
                      })
                    }
                  >
                    <CircleCheckBig size={16} />
                    Resolve
                  </button>
                )}
              </section>
            ))}
          </div>
        </div>
        <div className="work-side">
          <section className="card tint">
            <h2>
              <MailCheck size={17} />
              Support inbox
            </h2>
            <strong className="count-big">
              {me.requests.filter((r: any) => r.state === "New").length}
            </strong>
            <p>New enquiries waiting for a response</p>
          </section>
          <details className="card">
            <summary>Service configuration</summary>
            <p>
              Production is blocked. Configured services still need
              connectivity, failure and recovery tests.
            </p>
            <div className="team-list">
              {me.services.map(([name, state]: [string, string]) => (
                <div key={name} className="flow spread">
                  <strong>{name}</strong>
                  <span>{state}</span>
                </div>
              ))}
            </div>
          </details>
        </div>
      </div>
      {subscriptionsEnabled && <Transfer />}
      {subscriptionsEnabled && (
        <form
          className="card"
          onSubmit={(e) => {
            const b = fd(e);
            if (confirm("Publish changes to this price?"))
              j.run(async () => {
                await api("price", {
                  id: b.id,
                  cap: Number(b.cap),
                  usd: Number(b.usd),
                });
                await reload();
              }, "Saved.");
          }}
        >
          <h2>Plan catalogue</h2>
          {me.plans.map((p: any) => (
            <p key={p.id}>
              {p.id} · USD {p.usd} · Limit {p.cap}
            </p>
          ))}
          <Field name="id" label="Plan name · match exactly to edit" />
          <Field name="cap" label="Employee limit" type="number" min={1} />
          <Field name="usd" label="Monthly USD" type="number" min={0} />
          {j.feedback}
          <Submit busy={j.busy}>Save plan</Submit>
        </form>
      )}
    </>
  );
}
function Transfer() {
  const j = useJob();
  return (
    <details className="card">
      <summary>Verify a fictional bank transfer</summary>
      <form
        onSubmit={(e) => {
          const v = fd(e),
            form = e.currentTarget;
          if (
            !confirm(
              "Confirm the fictional bank reference and exact total have been independently checked? This records a local settlement.",
            )
          )
            return;
          j.run(async () => {
            const result = await api("confirm-transfer", {
              ...v,
              amount: Math.round(Number(v.amount) * 100),
            });
            if (result.status !== "paid")
              throw Object.assign(
                new Error("Already recorded. Check the invoice history."),
                { status: 409 },
              );
            form.reset();
          }, "Local settlement recorded. The customer can download the receipt.");
        }}
      >
        <p>
          Check the reference and amount against the fictional bank record
          before confirming. Never enter real financial information.
        </p>
        <Field name="site" label="Company site address" />
        <Field name="invoice" label="Invoice number" />
        <Field
          name="amount"
          type="number"
          min="0.01"
          step="0.01"
          label="Total in USD"
        />
        <Field
          name="reference"
          label="Fictional bank reference"
          minLength={6}
          maxLength={80}
        />
        {j.feedback}
        <Submit busy={j.busy}>Confirm transfer</Submit>
      </form>
    </details>
  );
}
function Ethics({ me }: any) {
  const d = useData("ethics"),
    j = useJob();
  const act = async (body: any) => {
    await api("ethics", body);
    await d.reload();
  };
  const reviewer = me.role === "Compliance";
  const [showHistory, expandHistory] = useState(false);
  const [personal, viewOwn] = useState(false);
  const review = reviewer && !personal;
  const regs = (d.data?.regs ?? []).filter((r: any) =>
    review ? r.userId !== me.id : r.userId === me.id,
  );
  const materials = (d.data?.materials ?? []).filter(
    (x: any) => !personal || x.state !== "Draft",
  );
  const pending = regs.filter((r: any) => r.status === "Pending");
  const drafts = materials.filter((x: any) => x.state === "Draft");
  const work = materials.filter(
    (x: any) => x.state !== "Draft" && !x.completed,
  );
  const declaration = (r: any) => (
    <div className="card" key={r.id}>
      <h3>
        {r.kind} · {r.status}
      </h3>
      <small>
        {date(r.created)} ·{" "}
        {r.userId === me.id
          ? "Your declaration"
          : "Member " + r.userId.slice(0, 8)}
      </small>
      <p>
        {r.detail.party} · {r.detail.currency} {r.detail.amount} ·{" "}
        {r.detail.detail}
      </p>
      <p>{r.reason}</p>
      {r.status === "Pending" &&
        me.role === "Compliance" &&
        r.userId !== me.id && (
          <form
            onSubmit={(e) => {
              const v = fd(e);
              if (confirm("Record final decision?"))
                j.run(
                  () => act({ ...v, id: r.id, action: "decide" }),
                  "Decision recorded. You can find it in Past decisions.",
                );
            }}
          >
            <Field
              label="Decision"
              name="status"
              options={[
                { id: "", name: "Choose a decision" },
                "Approved",
                "Declined",
              ]}
            />
            <Field label="Rationale and mitigation" name="reason" />
            <Submit busy={j.busy}>Record decision</Submit>
          </form>
        )}
    </div>
  );
  const material = (x: any) => (
    <section className="card" key={x.id}>
      <h3>
        {x.title} · v{x.version} · {x.state}
      </h3>
      <p className="notice">{x.content}</p>
      {x.state === "Draft" ? (
        review &&
        x.author !== me.id && (
          <>
            {x.question && (
              <p>
                {x.question} · {String(x.correct)}
              </p>
            )}
            <button
              disabled={j.busy}
              onClick={() =>
                confirm("Approve and publish to staff?") &&
                j.run(() => act({ id: x.id, action: "approve" }))
              }
            >
              Approve and publish
            </button>
          </>
        )
      ) : x.completed ? (
        <p>Completed</p>
      ) : (
        <form
          onSubmit={(e) => {
            const v = fd(e);
            j.run(async () => {
              await act({
                id: x.id,
                action: "complete",
                answer: x.kind === "Policy" || v.answer === "True",
              });
              expandHistory(true);
            }, "Completion recorded.");
          }}
        >
          {x.kind === "Training" ? (
            <Field
              name="answer"
              label={x.question}
              options={[{ id: "", name: "Choose an answer" }, "True", "False"]}
            />
          ) : (
            <Check required>I have read this policy</Check>
          )}
          <Submit busy={j.busy}>Complete</Submit>
        </form>
      )}
    </section>
  );
  return (
    <>
      {d.state}
      <div className="toolbar">{j.feedback}</div>
      {reviewer && (
        <div role="group" aria-label="Ethics view" className="segments">
          <button aria-pressed={review} onClick={() => viewOwn(false)}>
            Reviews
          </button>
          <button aria-pressed={personal} onClick={() => viewOwn(true)}>
            My tasks
          </button>
        </div>
      )}
      {d.data &&
        (review ? (
          <>
            <div className="work-action">
              <h2>Awaiting review</h2>
              <span className="tag">
                {pending.length} declaration{pending.length === 1 ? "" : "s"} ·{" "}
                {drafts.length} draft{drafts.length === 1 ? "" : "s"}
              </span>
            </div>
            {!pending.length && !drafts.length && (
              <section className="card empty-state">
                No decisions waiting for you.
              </section>
            )}
            {pending.map(declaration)}
            {drafts.map(material)}
            {!!regs.some((r: any) => r.status !== "Pending") && (
              <details className="card">
                <summary>Past decisions</summary>
                {regs
                  .filter((r: any) => r.status !== "Pending")
                  .map(declaration)}
              </details>
            )}
            {!!materials.some((x: any) => x.state !== "Draft") && (
              <>
                <h2>Published policies and training</h2>
                {materials
                  .filter((x: any) => x.state !== "Draft")
                  .map(material)}
              </>
            )}
          </>
        ) : (
          <>
            <div className="work-action">
              <h2>My tasks</h2>
              <span className="tag">{work.length} to complete</span>
            </div>
            {!work.length && (
              <div className="card empty-state">
                You’re up to date with policies and training.
              </div>
            )}
            {work.map(material)}
            {me.role === "Owner" && (
              <details className="card">
                <summary>Create a policy or training</summary>
                <form
                  className="stack"
                  onSubmit={(e) => {
                    const v = fd(e),
                      f = e.currentTarget;
                    j.run(async () => {
                      await act({
                        ...v,
                        action: "draft",
                        correct: v.correct === "True",
                      });
                      f.reset();
                    }, "Draft sent for compliance approval.");
                  }}
                >
                  <h2>Policies and training</h2>
                  <Field
                    label="Type"
                    name="kind"
                    options={["Policy", "Training"]}
                  />
                  <Field name="title" label="Title · reuse for a new version" />
                  <Field name="content" area label="Content" />
                  <Field
                    name="question"
                    label="True or false assessment (training only)"
                    optional
                  />
                  <Field
                    name="correct"
                    label="Correct answer for training"
                    options={["True", "False"]}
                  />
                  <Submit busy={j.busy}>Submit draft</Submit>
                </form>
              </details>
            )}
            {drafts.length > 0 && (
              <>
                <h2>Awaiting approval</h2>
                {drafts.map(material)}
              </>
            )}
            <details className="card">
              <summary>Declare a conflict, gift or hospitality</summary>
              <form
                className="stack"
                onSubmit={(e) => {
                  const v = fd(e),
                    f = e.currentTarget;
                  j.run(async () => {
                    await act({
                      ...v,
                      amount: Number(v.amount),
                      action: "declare",
                    });
                    f.reset();
                  }, "Submitted for compliance review.");
                }}
              >
                <h2>Declarations</h2>
                <p>
                  Named submissions are visible to compliance reviewers.
                  Anonymous reporting is separate.
                </p>
                <Field
                  label="Declaration"
                  name="kind"
                  options={[
                    "Annual conflict",
                    "Event conflict",
                    "Gift",
                    "Hospitality",
                  ]}
                />
                <Field label="Third party or related interest" name="party" />
                <Field
                  label="Details and business purpose"
                  name="detail"
                  area
                />
                <div className="pair">
                  <Field
                    name="amount"
                    type="number"
                    step=".01"
                    min={0}
                    defaultValue={0}
                    label="Value (zero for conflicts)"
                  />
                  <Field
                    name="currency"
                    label="Currency"
                    options={["USD", "GBP", "EUR", "AED", "SGD", "LKR"]}
                  />
                </div>
                <Submit busy={j.busy}>Submit declaration</Submit>
              </form>
            </details>
            {!!regs.length && (
              <>
                <h2>My declarations</h2>
                {regs.map(declaration)}
              </>
            )}
            {materials.some((x: any) => x.completed) && (
              <details
                open={showHistory}
                onToggle={(e) => expandHistory(e.currentTarget.open)}
                className="card"
              >
                <summary>Completed training and policies</summary>
                {materials.filter((x: any) => x.completed).map(material)}
              </details>
            )}
          </>
        ))}
      {["Compliance", "Owner"].includes(me.role) &&
        !!d.data?.completions.length && (
          <button onClick={() => csv("completions", d.data.completions)}>
            Export completion records
          </button>
        )}
    </>
  );
}
