"use client";
import {
  Download,
  Inbox,
  Bell,
  RotateCcw,
  ChevronRight,
  ArrowRight,
  Clock3,
  LockKeyhole,
  Search,
} from "lucide-react";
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
  useData,
  useJob,
} from "./ui";
import { FileList, Upload } from "./attachments";
import { LiveChat } from "./chat";
import { chatKinds } from "../shared/chat";
import { Stats } from "./market";
import { tracked } from "../shared/actions";
function actionFor(c: any, senior: boolean, task?: { kind: string }) {
  if (c.stage === "Closed") return "View history";
  if (task) return "Complete " + task.kind.toLowerCase();
  if (!senior)
    return c.stage === "Assigned"
      ? "Start investigation"
      : c.stage === "Under Investigation"
        ? "Record findings"
        : c.stage === "Awaiting Information"
          ? "Check for replies"
          : "Review activity";
  return (
    (
      {
        Received: "Acknowledge report",
        Reopened: "Review report",
        "Initial Review": "Begin triage",
        Triage: c.owner ? "Confirm assignment" : "Assign handler",
        Assigned: "Start investigation",
        "Under Investigation": "Review progress",
        "Awaiting Information": "Check for replies",
        "Decision Review": "Review decision",
        Resolved: "Send closure feedback",
      } as Record<string, string>
    )[c.stage] || "View case"
  );
}
const assignmentFilters = ["All assignments", "Assigned to me", "Unassigned"];
const targetDate = (value: string) =>
  new Date(value).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
export function Cases({ me, reload }: any) {
  const [ref, select] = useState(""),
    [search, filter] = useState(""),
    [test, set] = useState(false),
    [status, show] = useState("All statuses"),
    [assignment, assign] = useState("All assignments"),
    j = useJob();
  const senior = ["Intake", "Independent"].includes(me.role);
  const queue = test ? me.tests : me.cases;
  const tasks = new Map<string, { due: string; kind: string }>();
  const refs = new Set(queue.map((c: any) => c.ref));
  for (const task of me.myTasks || [])
    if (refs.has(task.ref) && !tasks.has(task.ref)) tasks.set(task.ref, task);
  const target = (c: any) =>
    c.stage === "Closed"
      ? null
      : tasks.get(c.ref)?.due || (c.acknowledged ? c.feedbackDue : c.ackDue);
  const dueTime = (c: any) => Date.parse(target(c)) || Infinity;
  const now = new Date(),
    tomorrow = Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() + 1,
    );
  const open = queue.filter((c: any) => c.stage !== "Closed");
  const urgent = open.filter((c: any) => dueTime(c) < +tomorrow);
  const rows = queue
    .filter(
      (c: any) =>
        (status === "All statuses" || status === c.stage) &&
        (assignment === "All assignments" ||
          (assignment === "Assigned to me" ? c.owner === me.id : !c.owner)) &&
        [c.ref, c.category, c.severity, c.stage, c.form]
          .join(" ")
          .toLowerCase()
          .includes(search.trim().toLowerCase()),
    )
    .sort((a: any, b: any) => dueTime(a) - dueTime(b));
  const next = rows.find((c: any) => c.stage !== "Closed");
  const view = (id: string) => {
    select(id);
    window.scrollTo(0, 0);
  };
  const clear = () => {
    show("All statuses");
    assign("All assignments");
    filter("");
  };
  const filtered =
    search || assignment !== "All assignments" || status !== "All statuses";
  const back = async () => {
    select("");
    window.scrollTo(0, 0);
    await reload();
  };
  if (ref) return <CaseView key={ref} me={me} refId={ref} back={back} />;
  return (
    <>
      {me.accessEnds && (
        <p className="note">
          Your external access ends {date(me.accessEnds)}. Only cases shared
          with you are shown.
        </p>
      )}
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
      <div className="work-action">
        <p>
          {test
            ? "Test reports only"
            : open.length +
              " open · " +
              urgent.length +
              " due today or overdue (UTC)"}
          {!test &&
            me.role === "Investigator" &&
            " · " + tasks.size + " with tasks for you"}
        </p>
        {next && (
          <button onClick={() => view(next.ref)}>
            {test
              ? "Review next test"
              : me.role === "Investigator"
                ? "Open next investigation"
                : "Review next case"}{" "}
            <ArrowRight size={17} />
          </button>
        )}
      </div>
      {j.feedback}
      <div className="work-grid">
        <div className="work-list">
          <section className="sheet">
            <div className="sheet-tools">
              <div className="segments" role="group" aria-label="Assignment">
                {assignmentFilters.map((name, i) => (
                  <button
                    key={name}
                    aria-pressed={assignment === name}
                    onClick={() => assign(name)}
                  >
                    {i ? name : "All"}
                  </button>
                ))}
              </div>
              <label className="quick-find">
                <Search size={16} />
                <input
                  type="search"
                  placeholder="Search cases"
                  aria-label="Search"
                  value={search}
                  onChange={(e) => filter(e.target.value)}
                />
              </label>
              <select
                aria-label="Status"
                value={status}
                onChange={(e) => show(e.target.value)}
              >
                <option>All statuses</option>
                {[...new Set<string>(queue.map((c: any) => c.stage))].map(
                  (stage) => (
                    <option key={stage}>{stage}</option>
                  ),
                )}
              </select>
            </div>
            {rows.length ? (
              <table className="queue">
                <thead>
                  <tr>
                    <th>Case</th>
                    <th>Next action</th>
                    <th aria-sort="ascending">Target ↑</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((c: any) => {
                    const due = target(c),
                      late = dueTime(c) < +now,
                      soon = dueTime(c) < +tomorrow;
                    return (
                      <tr key={c.ref}>
                        <td>
                          <button
                            className="plain case-open"
                            aria-label={c.ref}
                            onClick={() => view(c.ref)}
                          >
                            <strong>{c.category}</strong>
                            <small>{c.ref}</small>
                          </button>
                          <small>
                            {c.severity}
                            {c.form && " · " + c.form}
                          </small>
                        </td>
                        <td>
                          <strong>
                            {actionFor(c, senior, tasks.get(c.ref))}
                          </strong>
                          <small>
                            {c.stage} ·{" "}
                            {c.owner === me.id
                              ? "Assigned to me"
                              : c.owner
                                ? "Assigned"
                                : "Unassigned"}
                          </small>
                        </td>
                        <td>
                          <span
                            className={
                              "due-tag" + (late ? " late" : soon ? " soon" : "")
                            }
                          >
                            {!due
                              ? "Closed"
                              : late
                                ? "Overdue"
                                : soon
                                  ? "Today"
                                  : targetDate(due)}
                          </span>
                          {due && soon && <small>{targetDate(due)}</small>}
                          <ChevronRight size={16} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <div className="empty-state">
                <span className="tile">
                  <Inbox size={23} />
                </span>
                <p>
                  {filtered
                    ? "No accessible cases match this view."
                    : test
                      ? "No test reports yet."
                      : senior
                        ? "There are no reports in this queue."
                        : "Cases shared with you will appear here."}
                </p>
                {filtered && (
                  <button className="outline" onClick={clear}>
                    <RotateCcw size={16} />
                    Clear filters
                  </button>
                )}
              </div>
            )}
          </section>
          <div className="queue-tools">
            <Check
              checked={test}
              onChange={() => {
                set(!test);
                clear();
              }}
            >
              Show test reports only
            </Check>
            {["Intake", "Independent"].includes(me.role) && !test && (
              <button
                className="outline"
                disabled={j.busy}
                onClick={() =>
                  confirm(
                    "Export all authorised live records to this device?",
                  ) &&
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
          {!test && rows.length > 0 && (
            <details className="card">
              <summary>Case trends · last 12 weeks</summary>{" "}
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
            </details>
          )}
        </div>
        <div className="work-side">
          <section className="card tint">
            <h2>
              <Clock3 size={18} />
              Internal targets
            </h2>
            <strong className="count-big">
              {urgent.length} <small>of {open.length} open</small>
            </strong>
            <progress
              aria-label="Due today or overdue"
              value={urgent.length}
              max={open.length || 1}
            />
            <p>
              {urgent.length
                ? "Due today or already overdue."
                : "Nothing due today or overdue."}
            </p>
            <small>
              Targets use UTC. Your own tasks take priority over the case
              target.
            </small>
          </section>
          {!test && (
            <section className="card alerts">
              <h2>
                <Bell size={18} />
                Notifications
              </h2>
              {!me.notices.length && <p>No notifications yet.</p>}
              {me.notices.map((n: any, i: number) => (
                <button className="plain" key={i} onClick={() => view(n.ref)}>
                  <span>{n.kind}</span>
                  <small>
                    {n.ref} · {date(n.created)}
                  </small>
                </button>
              ))}
            </section>
          )}
        </div>
      </div>
    </>
  );
}
function CaseView({ me, refId, back }: any) {
  const d = useData("case", { action: "detail", ref: refId }),
    j = useJob(),
    chatSend = useJob(),
    [kind, choose] = useState("Internal note"),
    [chatOpen, showChat] = useState(false),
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
  const myWork = openWork
    .filter((x: any) => x.userId === me.id)
    .sort((a: any, b: any) => Date.parse(a.due) - Date.parse(b.due));
  return (
    <>
      <div className="flow spread">
        <button className="plain link" onClick={back}>
          ← All cases
        </button>
        {!chatOpen && (
          <button
            disabled={j.busy}
            className="plain danger"
            onClick={() =>
              confirm(
                "Recuse this case? This may permanently restrict access.",
              ) && j.run(() => change("Recuse"))
            }
          >
            Recuse
          </button>
        )}
      </div>
      <div className="toolbar">
        {d.state}
        {!chatOpen && j.feedback}
      </div>
      <div className="card case-header">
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
        <small>
          Assigned to{" "}
          {c.people.find((u: any) => u.id === c.owner)?.name || "nobody"}
          {c.third && " · Third-party report"}
          {c.meeting && " · Confidential meeting requested"}
        </small>
      </div>
      {!c.test && (
        <LiveChat
          active={chatOpen}
          select={showChat}
          snapshot={c}
          onLost={() => void back().catch(() => {})}
        >
          <form
            className="chat-compose"
            onSubmit={(e) => {
              const { text } = fd(e),
                form = e.currentTarget;
              chatSend.run(async () => {
                await change("Record", { kind: "Message", text });
                form.reset();
              });
            }}
          >
            <Field
              name="text"
              label="Visible to reporter"
              area
              rows={2}
              placeholder="Write a reply to the reporter…"
              maxLength={10000}
              disabled={chatSend.busy}
            />
            <Submit busy={chatSend.busy || j.busy}>Send message</Submit>
            {chatSend.feedback}
          </form>
        </LiveChat>
      )}
      <div className="case-overview" id="case-overview" hidden={chatOpen}>
        <div className="card next-step">
          <div className="flow spread">
            <h2>Next step</h2>
            {c.stage !== "Closed" && (
              <span className="tag">
                {c.acknowledged
                  ? "Feedback by (UTC) " + targetDate(c.feedbackDue)
                  : "Acknowledge by (UTC) " + targetDate(c.ackDue)}
              </span>
            )}
          </div>
          {!!openWork.length && (
            <p>
              Complete {openWork.length} open{" "}
              {openWork.length === 1 ? "item" : "items"} before decision,
              resolution or closure.
            </p>
          )}
          {myWork.length > 0 && (
            <button
              className="outline"
              onClick={() =>
                document.getElementById("activity-" + myWork[0].id)?.focus()
              }
            >
              Your {myWork[0].kind.toLowerCase()} · due{" "}
              {targetDate(myWork[0].due)} UTC <ArrowRight size={16} />
            </button>
          )}
          {c.stage === "Decision Review" && c.decisionBy === me.id && (
            <p>
              Another authorised officer must approve your findings.{" "}
              {c.senior &&
                (reviewers.length
                  ? "Request a review below if needed."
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
                stage === "Under Investigation" &&
                c.stage === "Decision Review";
              if (returning && (!c.senior || c.decisionBy === me.id))
                return null;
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
        <div className="card">
          <h2>Report details</h2>
          <p>
            {date(c.submitted)} · Acknowledge by (UTC) {targetDate(c.ackDue)} ·
            Feedback by (UTC) {targetDate(c.feedbackDue)}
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
          <details>
            <summary>Escalation, holds and export</summary>
            <div className="flow">
              {["Escalate", ...(c.senior && !c.hold ? ["Hold"] : [])].map(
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
                    confirm(
                      "Download this sensitive case file to your device?",
                    ) &&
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
          </details>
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
                    j.run(
                      () => change("Request review", v),
                      "Review requested.",
                    );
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
          <h2>Internal case activity</h2>
          <form
            className="internal-box"
            onSubmit={(e) => {
              const v = fd(e),
                f = e.currentTarget;
              j.run(async () => {
                await change("Record", v);
                f.reset();
              });
            }}
          >
            <strong className="row">
              <LockKeyhole size={16} aria-hidden /> Only the authorised case
              team can read this entry.
            </strong>
            <Field
              label="Add entry"
              name="kind"
              value={kind}
              onChange={(e: any) => choose(e.target.value)}
              options={[
                "Internal note",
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
              disabled={j.busy}
              name="text"
              area
              label="Internal only"
              maxLength={10000}
            />
            <Submit busy={j.busy}>Save entry</Submit>
          </form>
          {c.entries
            .filter((e: any) => c.test || !chatKinds.includes(e.kind))
            .map((e: any) => (
              <section
                key={e.id}
                className="note"
                id={"activity-" + e.id}
                tabIndex={-1}
              >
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
        {((me.enabled && !c.test) || c.files.length > 0) && (
          <section className="card asset-pick">
            <div className="row spread">
              <h2>Evidence</h2>
              {c.files.some((f: any) => f.scanState === "pending") && (
                <button
                  type="button"
                  className="outline"
                  disabled={j.busy}
                  onClick={() => j.run(d.reload)}
                >
                  Refresh status
                </button>
              )}
            </div>
            <FileList
              files={c.files}
              download={(id) => send("download", { id })}
            />
            {me.enabled && !c.test && (
              <Upload
                ready={me.scannerReady !== false}
                send={(base64) => send("upload", { base64 })}
                onStored={d.reload}
              />
            )}
          </section>
        )}
        <details className="card">
          <summary>Audit history</summary>
          {c.events.map((x: any) => (
            <p key={x.seq}>
              {new Date(x.created).toLocaleString()} · {x.action} · {x.actor}
            </p>
          ))}
        </details>
      </div>
    </>
  );
}
