"use client";
import { subscriptionsEnabled } from "../shared/features";
import { useState } from "react";
import {
  Inbox,
  ShieldCheck,
  Users,
  ArrowLeft,
  Mail,
  UserMinus,
} from "lucide-react";
import { api, Field, Check, Submit, fd, useJob, surfaceRoot } from "./ui";
import { publicationChecks } from "../shared/publication";
import {
  otherRoles,
  type OtherRole,
  type RecipientRole,
  type TeamRole,
} from "../shared/roles";

type Member = {
  id: string;
  email: string;
  aliases?: string;
  name: string;
  role: TeamRole | "Owner";
  active: boolean;
  verified: boolean;
  identity: boolean;
  reserve: boolean;
  expiry: string | null;
};

type TeamProps = {
  me: {
    site: string;
    invitationsEnabled?: boolean;
    invitationStatus?: Record<string, string>;
    members: Member[];
    workspace: { draft: unknown; tested: boolean };
  };
  initialRole?: RecipientRole;
  reload: () => Promise<void>;
  onReturn: () => void;
};

const options = [
  {
    title: "Intake",
    icon: Inbox,
    description: "Receives new reports and assigns cases.",
  },
  {
    title: "Independent",
    icon: ShieldCheck,
    description: "Handles escalations and reports involving the intake team.",
  },
  {
    title: "Other roles",
    icon: Users,
    description: "Add a CEO, investigator, survey manager or other staff.",
  },
] as const;

const duties: Record<OtherRole, string> = {
  CEO: "Views company report totals and status counts only. No access to individual reports or team settings.",
  Investigator: "Investigates assigned cases and submits findings for review.",
  External: "Works on assigned cases until the expiry date.",
  Survey: "Runs surveys and exit campaigns and sees eligible group results.",
  Finance: "Reviews pricing and changes the trial plan.",
  Employee: "Reads policies, completes training and submits declarations.",
  Compliance: "Reviews declarations and approves policies and training.",
  Partner: "Views this company’s subscription details.",
};

export function Team({ me, initialRole, reload, onReturn }: TeamProps) {
  const { intake, independent } = publicationChecks(
    me.members,
    me.workspace.draft,
    me.workspace.tested,
  );
  const status = { Intake: intake, Independent: independent };
  const [choice, choose] = useState<RecipientRole | "Other roles" | "">(
    initialRole ??
      (intake === "Missing"
        ? "Intake"
        : independent === "Missing"
          ? "Independent"
          : ""),
  );
  const [other, setOther] = useState<OtherRole | "">("");
  const [reserve, setReserve] = useState(false);
  const role = choice === "Other roles" ? other : choice;
  const invite = useJob();
  const revoke = useJob();
  const busy = invite.busy || revoke.busy;
  const [showHelp, setShowHelp] = useState(false);

  const [expanded, expand] = useState(!!choice);
  return (
    <>
      <div className="work-action">
        <button className="outline" onClick={onReturn}>
          <ArrowLeft size={16} />
          Back to portal setup
        </button>
        <button
          disabled={busy}
          aria-expanded={expanded}
          className={expanded ? "outline" : ""}
          onClick={() => expand(!expanded)}
        >
          {expanded ? "Close invitation" : "Invite member"}
        </button>
      </div>
      {expanded && (
        <form
          className="card"
          onSubmit={(e) => {
            const values = fd(e),
              form = e.currentTarget;
            if (!role) return;
            invite.run(
              async () => {
                await api("manage", {
                  action: "invite",
                  name: values.name,
                  email: values.email,
                  aliases: values.aliases || "",
                  emailInvite: !!values.emailInvite,
                  role,
                  identity: !!values.identity,
                  reserve,
                  ...(role === "External" ? { expiry: values.expiry } : {}),
                });
                form.reset();
                setReserve(false);
                setOther("");
                choose(
                  role !== "Intake" && intake === "Missing"
                    ? "Intake"
                    : (role !== "Independent" || reserve) &&
                        independent === "Missing"
                      ? "Independent"
                      : "",
                );
                setShowHelp(true);
                await reload();
              },
              values.emailInvite
                ? "Member added. Invitation queued. They must sign in to verify their account."
                : "Member added. They need to sign in once to verify their account.",
            );
          }}
        >
          <div className="flow spread">
            <h2>Add a team member</h2>
          </div>
          <p>
            To publish, choose two different people for Intake and Independent.
            People can submit reports without joining the team.
          </p>
          <fieldset disabled={busy} className="stack">
            <legend className="sr-only">Role</legend>
            <div className="role-options">
              {options.map(({ title, icon: Icon, description }) => (
                <label className="role-option" key={title}>
                  <span className="row spread">
                    <Icon size={21} aria-hidden="true" />
                    <input
                      type="radio"
                      name="choice"
                      value={title}
                      required
                      aria-label={title}
                      aria-describedby={"duty-" + title.split(" ")[0]}
                      checked={title === choice}
                      onChange={() => {
                        choose(title);
                        setReserve(false);
                        setOther("");
                      }}
                    />
                  </span>
                  <span className="flow">
                    <strong>{title}</strong>
                    {title !== "Other roles" && (
                      <span
                        className={
                          status[title] === "Verified" ? "tag done" : "tag"
                        }
                      >
                        {status[title]}
                      </span>
                    )}
                  </span>
                  <small id={"duty-" + title.split(" ")[0]}>
                    {description}
                  </small>
                </label>
              ))}
            </div>
            {choice === "Other roles" && (
              <div>
                <Field
                  label="Additional role"
                  name="otherRole"
                  value={other}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                    setOther(e.target.value as OtherRole | "")
                  }
                  options={[
                    { id: "", name: "Choose a role" },
                    ...otherRoles
                      .filter(
                        (role) =>
                          subscriptionsEnabled ||
                          !["Partner", "Finance"].includes(role),
                      )
                      .map((id) => ({ id, name: id })),
                  ]}
                />
                <p className="role-description" aria-live="polite">
                  {other && duties[other]}
                </p>
              </div>
            )}
            <div className="pair">
              <Field label="Full name" name="name" />
              <Field name="email" type="email" label="Work email" />
            </div>
            {["Intake", "Independent", "Investigator", "External"].includes(
              role,
            ) && (
              <Field
                name="aliases"
                optional
                maxLength={300}
                label="Other names for conflict checks (optional)"
                placeholder="Up to five names, separated by commas"
              />
            )}
            {role === "External" && (
              <Field
                name="expiry"
                label="Access expires at midnight UTC"
                type="date"
              />
            )}
            {role === "Independent" && (
              <details className="note">
                <summary>Optional backup for conflicts</summary>
                <Check checked={reserve} onChange={() => setReserve(!reserve)}>
                  Reserve for quarantined reports only
                </Check>
                <p>
                  Set up two verified reserves before an incident. If all
                  regular recipients are excluded, both reserves must accept
                  before either can view it. Reserves cannot view reporter
                  identities and do not count toward publication.
                </p>
              </details>
            )}
            {reserve && <strong>Independent reserve only</strong>}
            {!reserve &&
              ["Intake", "Independent", "Investigator"].includes(role) && (
                <Check key={role} name="identity">
                  Allow this person to view the reporter’s identity on cases
                  they can access
                </Check>
              )}
          </fieldset>
          {me.invitationsEnabled && (
            <Check name="emailInvite" defaultChecked>
              Send sign-in instructions to this member by email
            </Check>
          )}
          {invite.feedback}
          <Submit busy={busy}>Add member</Submit>
        </form>
      )}
      <div className="card">
        <h2>Authorised team</h2>
        {me.members.filter(
          (u) =>
            u.role === "Independent" &&
            u.reserve &&
            u.active &&
            u.verified &&
            !u.identity,
        ).length < 2 && (
          <p className="note">
            Set up two verified independent reserves before you need them. If
            all regular officers have a conflict, a report stays sealed until
            two eligible reserves agree to review it. New reserves cannot open
            older reports.
          </p>
        )}
        <details
          className="note"
          open={showHelp}
          onToggle={(e) => setShowHelp(e.currentTarget.open)}
        >
          <summary>How to verify a pending member</summary>
          <ol className="verification-steps">
            <li>
              Keep the owner window open. Open{" "}
              <a className="link" href={surfaceRoot || "/"}>
                Company sign in
              </a>{" "}
              in a private window for the member.
            </li>
            <li>
              Enter company site <b>{me.site}</b> and the member’s work email.
            </li>
            <li>
              {surfaceRoot
                ? "Choose Request code and check the member’s own inbox. For existing .invalid accounts, use the verified test inbox."
                : "Choose Request code, run the copied command in the project folder, then enter the code and sign in."}
            </li>
            <li>
              Sign out before switching members. Return here and select Refresh.
            </li>
          </ol>
        </details>
        {revoke.feedback}
        <div className="team-list">
          {me.members.map((u) => (
            <div className="flow spread" key={u.id}>
              <div className="member-name">
                <strong>{u.name}</strong>
                <small>{u.email}</small>
                {u.aliases && <small>Other names: {u.aliases}</small>}
                {u.active && !u.verified && me.invitationStatus?.[u.id] && (
                  <small>Invitation: {me.invitationStatus[u.id]}</small>
                )}
              </div>
              <div className="flow">
                <span>
                  {u.role}
                  {u.reserve && " · Reserve"}
                  {u.active && u.identity && " · Identity access"}
                </span>
                <span
                  className={
                    !u.active ||
                    (u.expiry && Date.parse(u.expiry) <= Date.now())
                      ? "tag inactive"
                      : u.verified
                        ? "tag live"
                        : "tag draft"
                  }
                >
                  {!u.active
                    ? "Revoked"
                    : u.expiry && Date.parse(u.expiry) <= Date.now()
                      ? "Expired"
                      : u.verified
                        ? "Verified"
                        : "Pending"}
                </span>
                {me.invitationsEnabled &&
                  u.active &&
                  !u.verified &&
                  !u.email.endsWith(".invalid") &&
                  (!u.expiry || Date.parse(u.expiry) > Date.now()) &&
                  u.role !== "Owner" && (
                    <button
                      className="outline"
                      disabled={
                        busy ||
                        ["Queued", "Retrying"].includes(
                          me.invitationStatus?.[u.id] || "",
                        )
                      }
                      onClick={() =>
                        confirm(
                          "Send sign-in instructions to " + u.email + "?",
                        ) &&
                        revoke.run(async () => {
                          await api("manage", {
                            action: "resend-invite",
                            id: u.id,
                          });
                          await reload();
                        }, "Invitation queued. Refresh to check delivery status.")
                      }
                    >
                      <Mail size={16} />
                      {me.invitationStatus?.[u.id]
                        ? "Resend invitation"
                        : "Send invitation"}
                    </button>
                  )}
                {u.active && u.role !== "Owner" && (
                  <button
                    disabled={busy}
                    className="danger"
                    onClick={() =>
                      confirm(
                        "Revoke access for " +
                          u.name +
                          " and transfer their cases to independent review?",
                      ) &&
                      revoke.run(async () => {
                        await api("manage", { action: "revoke", id: u.id });
                        await reload();
                      })
                    }
                  >
                    <UserMinus size={16} />
                    Revoke
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
