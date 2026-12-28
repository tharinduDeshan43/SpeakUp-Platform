"use client";
import { Metrics } from "./dashboard";
import {
  MailOpen,
  CircleCheckBig,
  Mails,
  Download,
  MailCheck,
} from "lucide-react";
import { useState } from "react";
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
  const [limited, limit] = useState(false);
  const [batch, show] = useState<{ id: string; codes: string[] } | null>(null);
  const d = useData("campaigns"),
    j = useJob(),
    [type, set] = useState<"Survey" | "Exit">("Survey");
  return (
    <>
      {d.state}
      {batch && (
        <div className="card">
          <h2>Save the participation codes</h2>
          <p>
            Download this list before leaving. It cannot be recovered. Shuffle
            printed slips and let participants draw one each without recording
            who got which code.
          </p>
          <div className="flow">
            <button
              onClick={() =>
                download("codes-" + batch.id + ".txt", batch.codes.join("\n"))
              }
            >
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
      <form
        className="card"
        onSubmit={(e) => {
          const v = fd(e),
            f = e.currentTarget;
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
              questions: v.questions.split("\n").filter(Boolean),
            });
            if (issued.codes) show(issued);
            f.reset();
            limit(false);
            await d.reload();
          }, "Campaign published.");
        }}
      >
        <h2>Anonymous questionnaires</h2>
        <p>
          Only final group averages are released. There are no individual names
          or email invitations. Share the same link with the whole group.
        </p>
        <Field
          label="Template"
          options={["Survey", "Exit"]}
          value={type}
          onChange={(e: any) => set(e.target.value)}
        />
        <Field name="title" label="Title" />
        <Field
          area
          key={type}
          name="questions"
          label="Statements · one per line, rated from 1 to 5"
          rows={8}
          defaultValue={templates[type].join("\n")}
        />
        <Field
          name="minimum"
          type="number"
          label="Minimum responses for release"
          min={5}
          max={10000}
          defaultValue={5}
        />
        <Check checked={limited} onChange={() => limit(!limited)}>
          Require an anonymous single-use code
        </Check>
        {limited ? (
          <Field
            label="Number of participation codes"
            type="number"
            name="quantity"
            min={5}
            max={2000}
            defaultValue={10}
          />
        ) : (
          <p>
            Anyone with the shared link can submit more than once. Use
            single-use codes to limit submissions.
          </p>
        )}
        {j.feedback}
        {batch && (
          <p>
            Save and clear the previous codes before publishing another
            questionnaire.
          </p>
        )}
        <button type="submit" disabled={j.busy || !!batch}>
          Publish questionnaire
        </button>
      </form>
      {d.data?.map((c: any) => (
        <section key={c.id} className="card">
          <h2>
            {c.title} · {c.type}
          </h2>
          {c.closed ? (
            c.results ? (
              <>
                <p>Closed · {c.count} submissions</p>
                {c.questions.map((q: string, i: number) => (
                  <p key={i}>
                    {q} <strong>{c.results[i]} / 5</strong>
                  </p>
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
                  : "Open link · repeat responses possible"}
              </p>
              <Integration me={me} id={c.id} title={c.title} />
              <button
                className="danger"
                disabled={j.busy}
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
            </>
          )}
        </section>
      ))}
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
                  For fictional transfer verification, give the InTalent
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
  return (
    <>
      <Metrics
        items={[
          ["All enquiries", me.requests.length, Mails],
          [
            "New enquiries",
            me.requests.filter((r: any) => r.state === "New").length,
            MailOpen,
          ],
          [
            "Resolved requests",
            me.requests.filter((r: any) => r.state === "Resolved").length,
            CircleCheckBig,
          ],
        ]}
      />
      <details className="card">
        <summary>Service configuration · local evaluation</summary>
        <p>
          Production is blocked. Configured services still need connectivity,
          failure and recovery tests.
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
      {subscriptionsEnabled && <Transfer />}
      <div className="card">
        <h2>Support and enquiries</h2>
        {!me.requests.length && (
          <div className="empty-state">
            <span className="tile">
              <MailCheck size={21} />
            </span>
            <p>No enquiries yet.</p>
          </div>
        )}
        {me.requests.map((r: any) => (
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
  return (
    <>
      {d.state}
      <div className="toolbar">{j.feedback}</div>
      <form
        className="card"
        onSubmit={(e) => {
          const v = fd(e),
            f = e.currentTarget;
          j.run(async () => {
            await act({ ...v, amount: Number(v.amount), action: "declare" });
            f.reset();
          }, "Submitted for compliance review.");
        }}
      >
        <h2>Declarations</h2>
        <p>
          Named submissions are visible to compliance reviewers. Anonymous
          reporting is separate.
        </p>
        <Field
          label="Declaration"
          name="kind"
          options={["Annual conflict", "Event conflict", "Gift", "Hospitality"]}
        />
        <Field label="Third party or related interest" name="party" />
        <Field label="Details and business purpose" name="detail" area />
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
      {d.data?.regs.map((r: any) => (
        <div className="card" key={r.id}>
          <h3>
            {r.kind} · {r.status}
          </h3>
          <small>
            {date(r.created)} · {r.userId}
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
                    j.run(() => act({ ...v, id: r.id, action: "decide" }));
                }}
              >
                <Field
                  label="Decision"
                  name="status"
                  options={["Approved", "Declined"]}
                />
                <Field label="Rationale and mitigation" name="reason" />
                <Submit busy={j.busy}>Record decision</Submit>
              </form>
            )}
        </div>
      ))}
      {me.role === "Owner" && (
        <form
          className="card"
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
          <Field label="Type" name="kind" options={["Policy", "Training"]} />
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
      )}
      {d.data?.materials.map((x: any) => (
        <section className="card" key={x.id}>
          <h3>
            {x.title} · v{x.version} · {x.state}
          </h3>
          <p className="notice">{x.content}</p>
          {x.state === "Draft" ? (
            me.role === "Compliance" && (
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
                j.run(() =>
                  act({
                    id: x.id,
                    action: "complete",
                    answer: x.kind === "Policy" || v.answer === "True",
                  }),
                );
              }}
            >
              {x.kind === "Training" ? (
                <Field
                  name="answer"
                  label={x.question}
                  options={["True", "False"]}
                />
              ) : (
                <Check required>I have read this policy</Check>
              )}
              <Submit busy={j.busy}>Complete</Submit>
            </form>
          )}
        </section>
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
