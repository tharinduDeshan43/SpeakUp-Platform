"use client";
import { Download, Inbox, Bell, RotateCcw } from "lucide-react";
import { CaseMetrics } from "./dashboard";
import { useState } from "react";
import {
  api,
  Check,
  csv,
  date,
  download,
  Field,
  fd,
  Submit,
  Upload,
  useData,
  useJob,
} from "./ui";
import { Stats } from "./market";
import { tracked } from "../shared/actions";
export function Cases({ me, reload }: any) {
  const [ref, select] = useState(""),
    [search, filter] = useState(""),
    [test, set] = useState(false),
    [status, show] = useState("All statuses"),
    [assignment, assign] = useState("All assignments"),
    j = useJob();
  const rows = (test ? me.tests : me.cases).filter(
    (c: any) =>
      (status === "All statuses" || status === c.stage) &&
      (assignment === "All assignments" ||
        (assignment === "Assigned to me" ? c.owner === me.id : !c.owner)) &&
      [c.ref, c.category, c.severity, c.stage, c.form]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  const back = async () => {
    select("");
    await reload();
  };
  if (ref) return <CaseView me={me} refId={ref} back={back} />;
  return (
    <>
      <CaseMetrics items={test ? me.tests : me.cases} id={me.id} />
      {!!me.recovery?.length && !test && (
        <section className="card">
          <h2>Independent reserve review</h2>
          <p>
            These reports have no eligible regular recipient. Two reserves must
            agree to review each report before its contents are available.
            Recuse yourself if you discover a conflict.
          </p>
          {me.recovery.map((r: any) => (
            <div key={r.ticket} className="flow spread">
              <strong>Restricted item {r.ticket.slice(0, 8)}</strong>
              {r.waiting ? (
                <span>Waiting for a second reserve</span>
              ) : (
                <button
                  disabled={j.busy}
                  onClick={() =>
                    confirm(
                      "Accept independent review of this restricted item?",
                    ) &&
                    j.run(async () => {
                      await api("recovery", { ticket: r.ticket });
                      await reload();
                    }, "Review recorded.")
                  }
                >
                  Accept review
                </button>
              )}
            </div>
          ))}
        </section>
      )}
      <div className="card">
        <div className="flow spread">
          <Check
            checked={test}
            onChange={() => {
              set(!test);
              assign("All assignments");
              show("All statuses");
            }}
          >
            Show test reports only
          </Check>
          {["Intake", "Independent"].includes(me.role) && !test && (
            <button
              className="outline"
              disabled={j.busy}
              onClick={() =>
                confirm("Export all authorised live records to this device?") &&
                j.run(async () => {
                  const records = await api("register-export");
                  csv("register", records);
                })
              }
            >
              <Download size={16} />
              Export register
            </button>
          )}
        </div>
        <div className="columns">
          <Field
            label="Assignment"
            value={assignment}
            onChange={(e: any) => assign(e.target.value)}
            options={["All assignments", "Assigned to me", "Unassigned"]}
          />
          <Field
            label="Search"
            optional
            placeholder="Reference, category, severity"
            value={search}
            onChange={(e: any) => filter(e.target.value)}
          />
          <Field
            label="Status"
            value={status}
            options={[
              "All statuses",
              ...new Set((test ? me.tests : me.cases).map((c: any) => c.stage)),
            ]}
            onChange={(e: any) => show(e.target.value)}
          />
        </div>
        {j.feedback}
        {rows.length ? (
          <div className="scroll">
            <table className="case-table">
              <thead>
                <tr>
                  <th>Reference</th>
                  <th>Category</th>
                  <th>Status</th>
                  <th>Internal target</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c: any) => {
                  const due = c.acknowledged ? c.feedbackDue : c.ackDue;
                  return (
                    <tr key={c.ref}>
                      <td data-label="Reference">
                        <button
                          className="plain link"
                          onClick={() => select(c.ref)}
                        >
                          {c.ref}
                        </button>
                      </td>
                      <td data-label="Category">
                        {c.category} · {c.severity}
                        {c.form && " · " + c.form}
                      </td>
                      <td data-label="Status">
                        <span
                          className={
                            ["Closed", "Resolved"].includes(c.stage)
                              ? "tag live"
                              : "tag"
                          }
                        >
                          {c.stage}
                        </span>
                      </td>
                      <td data-label="Internal target">
                        {c.stage === "Closed"
                          ? "Closed"
                          : (Date.parse(due) < Date.now() ? "Overdue · " : "") +
                            date(due)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state">
            <span className="tile">
              <Inbox size={23} />
            </span>
            <p>No accessible cases match this view.</p>
            {(search ||
              assignment !== "All assignments" ||
              status !== "All statuses") && (
              <button
                className="outline"
                onClick={() => {
                  filter("");
                  assign("All assignments");
                  show("All statuses");
                }}
              >
                <RotateCcw size={16} />
                Clear filters
              </button>
            )}
          </div>
        )}
      </div>
      {!test && (
        <>
          <details className="card">
            <summary>
              <Bell size={16} />
              Notifications ({me.notices.length})
            </summary>
            {me.notices.map((n: any, i: number) => (
              <p key={i}>
                {date(n.created)} · {n.kind} ·{" "}
                <button className="plain link" onClick={() => select(n.ref)}>
                  {n.ref}
                </button>
              </p>
            ))}
          </details>
          {rows.length > 0 && (
            <div>
              <h2>Matching cases · last 12 weeks</h2>
              <Stats
                rows={rows
                  .map((c: any) => ({
                    ...c,
                    day:
                      83 -
                      Math.floor(
                        (Date.now() - Date.parse(c.submitted)) / 86400000,
                      ),
                  }))
                  .filter((c: any) => c.day >= 0)}
              />
            </div>
          )}
        </>
      )}
    </>
  );
}
function CaseView({ me, refId, back }: any) {
  const d = useData("case", { action: "detail", ref: refId }),
    j = useJob(),
    [kind, choose] = useState("Internal note"),
    [identity, reveal] = useState("");
  const c = d.data;
  const send = (action: string, b: any = {}) =>
    api("case", { ...b, ref: refId, action });
  const change = async (a: string, b: any = {}) => {
    const r = await send(a, b);
    if (r.removed) await back();
    else await d.reload();
  };
  if (!c)
    return (
      <>
        <button onClick={back}>All cases</button>
        {d.state}
      </>
    );
  const people = c.people.map((u: any) => ({
    id: u.id,
    name: u.name + " · " + u.role,
  }));
  const reviewers = people.filter((p: any) =>
    c.people.some(
      (u: any) =>
        u.id === p.id &&
        u.id !== me.id &&
        u.id !== c.decisionBy &&
        ["Independent", "Intake"].includes(u.role),
    ),
  );
  const openWork = c.entries.filter(
    (x: any) => tracked.includes(x.kind) && !x.done,
  );
  return (
    <>
      <button className="plain" onClick={back}>
        ← All cases
      </button>
      <div className="toolbar">
        {d.state}
        {j.feedback}
      </div>
      <div className="card">
        <div className="flow">
          <h2>{c.ref}</h2>
          <span className="tag">{c.stage}</span>
          {c.independent && <b>Independent</b>}
          {c.hold && <b>Legal hold</b>}
        </div>
        <strong>
          {c.category} · {c.mode} · {c.severity}
          {c.form && " · " + c.form}
          {c.test ? " · Test" : ""}
        </strong>
        <p>
          {date(c.submitted)} · Acknowledge by {date(c.ackDue)} · Feedback by{" "}
          {date(c.feedbackDue)}
        </p>
        <p>
          Assigned to{" "}
          {c.people.find((u: any) => u.id === c.owner)?.name || "nobody"}{" "}
          {c.third && "· Third-party report"}{" "}
          {c.meeting && "· Confidential meeting requested"}
        </p>
        {[c.description, c.involved, c.extra, c.responses, c.outcome].map(
          (text, i) =>
            text && (
              <p className="notice" key={i}>
                {text}
              </p>
            ),
        )}
        {c.canIdentify &&
          (identity ? (
            <p className="note">{identity}</p>
          ) : (
            <button
              className="outline"
              onClick={() =>
                confirm("Open the identity vault? Access is logged.") &&
                j.run(async () => reveal((await send("identity")).identity))
              }
            >
              View identity
            </button>
          ))}
        <div className="flow">
          {["Recuse", "Escalate", ...(c.senior && !c.hold ? ["Hold"] : [])].map(
            (a) => (
              <button
                disabled={j.busy}
                className="danger"
                key={a}
                onClick={() =>
                  confirm(
                    a + " this case? This may permanently restrict access.",
                  ) && j.run(() => change(a))
                }
              >
                {a}
              </button>
            ),
          )}
          {c.senior && (
            <button
              className="outline"
              onClick={() =>
                confirm("Download this sensitive case file to your device?") &&
                j.run(async () =>
                  download(
                    c.ref + ".json",
                    JSON.stringify(await send("Export"), null, 2),
                    "application/json",
                  ),
                )
              }
            >
              Export investigation
            </button>
          )}
        </div>
        {c.senior && (
          <div className="pair">
            <form
              onSubmit={(e) => {
                const v = fd(e);
                if (
                  v.action === "Exclude" &&
                  !confirm("Exclude this person and reroute independently?")
                )
                  return;
                if (
                  v.action === "Assign" &&
                  c.owner &&
                  c.owner !== v.id &&
                  !confirm(
                    "Transfer this case? A previous assigned investigator loses access and open tasks transfer to the new owner.",
                  )
                )
                  return;
                j.run(() => change(v.action, v));
              }}
            >
              <Field name="id" label="Eligible handler" options={people} />
              <Field
                name="action"
                label="Access action"
                options={["Assign", "Exclude"]}
              />
              <Submit busy={j.busy}>Apply</Submit>
            </form>
            <form
              onSubmit={(e) => {
                const v = fd(e);
                j.run(() => change("Severity", v));
              }}
            >
              <Field
                name="value"
                label="Severity"
                defaultValue={c.severity}
                options={["Standard", "High", "Critical"]}
              />
              <Submit busy={j.busy}>Update severity</Submit>
            </form>
          </div>
        )}
        {c.senior && reviewers.length > 0 && (
          <details>
            <summary>Request another officer’s review</summary>
            <form
              onSubmit={(e) => {
                const v = fd(e);
                if (
                  confirm(
                    "Grant this officer access to the case and request a review?",
                  )
                )
                  j.run(() => change("Request review", v), "Review requested.");
              }}
            >
              <p>
                The current assignment stays in place. The reviewer can access
                this case.
              </p>
              <Field name="id" label="Second reviewer" options={reviewers} />
              <Submit busy={j.busy}>Request review</Submit>
            </form>
          </details>
        )}
        {c.senior &&
          c.hold &&
          (c.holdReleaseBy === me.id ? (
            <p>
              Hold remains active until another officer approves the release.
            </p>
          ) : (
            <details>
              <summary>
                {c.holdReleaseBy
                  ? "Review hold release"
                  : "Request hold release"}
              </summary>
              <form
                onSubmit={(e) => {
                  const v = fd(e);
                  if (
                    confirm(
                      "Record this hold decision? Two different officers must agree to lift the hold.",
                    )
                  )
                    j.run(() => change("Release hold", v));
                }}
              >
                <Field
                  name="text"
                  label="Internal justification"
                  area
                  maxLength={10000}
                />
                <Submit busy={j.busy}>
                  {c.holdReleaseBy ? "Approve release" : "Submit request"}
                </Submit>
              </form>
            </details>
          ))}
      </div>
      <div className="card">
        <h2>Case activity</h2>
        {c.entries.map((e: any) => (
          <section key={e.id} className="note">
            <strong>{e.kind}</strong> · {date(e.created)}{" "}
            {e.due &&
              " · Due " +
                e.due.slice(0, 10) +
                " UTC · " +
                (c.people.find((u: any) => u.id === e.userId)?.name ||
                  "Previous handler")}
            <div className="notice">{e.text}</div>
            {tracked.includes(e.kind) &&
              (e.done
                ? "Completed"
                : (c.senior || me.id === e.userId) && (
                    <button
                      onClick={() =>
                        j.run(() => change("Complete", { id: e.id }))
                      }
                    >
                      Complete
                    </button>
                  ))}
          </section>
        ))}
        <form
          onSubmit={(e) => {
            const v = fd(e),
              f = e.currentTarget;
            j.run(async () => {
              await change("Record", v);
              f.reset();
            });
          }}
        >
          <Field
            label="Add entry"
            name="kind"
            value={kind}
            onChange={(e: any) => choose(e.target.value)}
            options={[
              "Internal note",
              "Message",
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
            ]}
          />
          {tracked.includes(kind) && (
            <>
              <Field
                name="id"
                label="Task owner with current case access"
                options={people.filter((p: any) =>
                  c.participants.some((u: any) => u.id === p.id),
                )}
              />
              <Field name="due" label="Due" type="date" />
            </>
          )}
          <Field
            name="text"
            area
            label={kind === "Message" ? "Visible to reporter" : "Internal only"}
            maxLength={10000}
          />
          <Submit busy={j.busy}>
            {kind === "Message" ? "Send message" : "Save entry"}
          </Submit>
        </form>
        {!c.optedOut && (
          <form
            onSubmit={(e) => {
              const v = fd(e);
              j.run(() => change("Schedule", { days: Number(v.days) }));
            }}
          >
            {c.followUp && <p>Scheduled for {date(c.followUp)}</p>}
            <Field
              name="days"
              label="Mailbox protection check-in · days from now"
              options={[30, 60, 90, 180]}
            />
            <Submit busy={j.busy}>Schedule check-in</Submit>
          </form>
        )}
      </div>
      <div className="card">
        <h2>Next step</h2>
        {!!openWork.length && (
          <p>
            Complete {openWork.length} open tasks or actions before decision,
            resolution or closure.
          </p>
        )}
        {c.stage === "Decision Review" && c.decisionBy === me.id && (
          <p>
            Another authorised officer must approve your findings.{" "}
            {c.senior &&
              (reviewers.length
                ? "Request a review above if needed."
                : "Ask the owner to verify another eligible officer.")}
          </p>
        )}
        {c.next
          .filter(
            (s: string) =>
              c.senior ||
              [
                "Under Investigation",
                "Awaiting Information",
                "Decision Review",
              ].includes(s),
          )
          .map((stage: string) => {
            if (stage === "Resolved" && c.decisionBy === me.id) return null;
            const returning =
              stage === "Under Investigation" && c.stage === "Decision Review";
            if (returning && (!c.senior || c.decisionBy === me.id)) return null;
            if (
              openWork.length &&
              ["Decision Review", "Resolved", "Closed"].includes(stage)
            )
              return null;
            const prompt = returning
              ? "Changes required before approval (internal)"
              : stage === "Initial Review" && !c.acknowledged
                ? "Acknowledgement to reporter"
                : (
                    {
                      Closed: "Closure feedback to reporter",
                      Resolved: "Internal approval rationale",
                      Reopened: "Reason to reopen",
                      "Decision Review": "Findings",
                    } as any
                  )[stage];
            return (
              <form
                key={stage}
                onSubmit={(e) => {
                  const v = fd(e);
                  if (
                    ["Resolved", "Closed", "Reopened"].includes(stage) &&
                    !confirm("Confirm transition to " + stage + "?")
                  )
                    return;
                  j.run(() => change("Transition", { ...v, stage }));
                }}
              >
                {stage === "Decision Review" && (
                  <Field
                    name="outcome"
                    label="Outcome"
                    options={[
                      "Substantiated",
                      "Unsubstantiated",
                      "Inconclusive",
                      "Referred",
                      "Out of scope",
                    ]}
                  />
                )}
                {prompt && <Field label={prompt} name="text" area />}
                <Submit busy={j.busy}>
                  {returning ? "Return for changes" : "Move to " + stage}
                </Submit>
              </form>
            );
          })}
        {!c.senior && (
          <small>
            Intake and independent officers manage approvals, closure and
            reopening.
          </small>
        )}
      </div>
      {(me.enabled || c.files.length > 0) && (
        <div className="card">
          <h2>Evidence</h2>
          {c.files.map((f: any) => (
            <div key={f.id}>
              <p>
                {f.mime} · {Math.ceil(f.size / 1024)} KB · {date(f.created)}
                <br />
                SHA-256 {f.checksum}
              </p>
              <button
                onClick={() =>
                  j.run(async () => {
                    const file = await send("download", { id: f.id });
                    const a = document.createElement("a");
                    a.href =
                      "data:application/octet-stream;base64," + file.base64;
                    a.download = f.id + ".bin";
                    a.click();
                  })
                }
              >
                Download original (.bin)
              </button>
            </div>
          ))}
          {me.enabled && !c.test && (
            <Upload send={(base64) => change("upload", { base64 })} />
          )}
        </div>
      )}
      <details className="card">
        <summary>Audit history</summary>
        {c.events.map((x: any) => (
          <p key={x.seq}>
            {new Date(x.created).toLocaleString()} · {x.action} · {x.actor}
          </p>
        ))}
      </details>
    </>
  );
}
