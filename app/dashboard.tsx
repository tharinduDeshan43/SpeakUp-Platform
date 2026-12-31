"use client";
import {
  ArrowRight,
  FileText,
  Users,
  Link2,
  Plus,
  ClipboardCheck,
  PencilLine,
} from "lucide-react";
import { useState } from "react";
export const tabHelp: Record<string, string> = {
  "CEO dashboard": "All company forms · All time · Setup tests excluded",
  "Portal setup": "Select a form and continue from its last saved step.",
  Team: "Manage invitations, reporting routes and team access.",
  Readiness: "Check what’s ready for the selected form.",
  Integration: "Share the published version by link or QR code.",
  Feedback: "Manage anonymous surveys and view eligible results after closure.",
  Operations: "Review new enquiries and track resolved requests.",
  Ethics: "Complete training, read policies and track named declarations.",
};
type FormRow = { name: string; slug: string; version: number };
type MemberRow = { active: boolean; verified: boolean; expiry: string | null };
export function Overview({
  me,
  create,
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
  edit: (slug: string, destination: "Portal setup" | "Integration") => void;
  create: () => void;
  busy: boolean;
}) {
  const live = me.forms.filter((f) => f.version).length;
  const members = me.members.filter(
    (m) => m.active && (!m.expiry || Date.parse(m.expiry) > Date.now()),
  );
  const verified = members.filter((m) => m.verified).length;
  const pending = members.length - verified;
  const [filter, set] = useState("All");
  const [query, search] = useState("");
  const forms = me.forms.filter(
    (f) =>
      (filter === "All" ||
        (filter === "Published" ? !!f.version : !f.version)) &&
      (f.name + " " + f.slug)
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  return (
    <>
      <div className="work-action">
        <p>
          {live} published · {me.forms.length - live} in draft
        </p>
        <button onClick={create} disabled={busy}>
          <Plus size={18} />
          New form
        </button>
      </div>
      <div className="work-grid">
        <section className="sheet">
          <div className="sheet-tools">
            <div className="segments" role="group" aria-label="Form status">
              {["All", "Published", "Drafts"].map((x) => (
                <button
                  key={x}
                  aria-pressed={filter === x}
                  onClick={() => set(x)}
                >
                  {x}
                </button>
              ))}
            </div>
            <input
              type="search"
              aria-label="Search forms"
              placeholder="Search forms"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </div>
          {forms.map((f) => (
            <article key={f.slug} className="form-line">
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
              <div className="row">
                {f.version > 0 && (
                  <button
                    className="plain link"
                    aria-label={"Share " + f.name}
                    disabled={busy}
                    onClick={() => edit(f.slug, "Integration")}
                  >
                    <Link2 size={16} />
                    Share
                  </button>
                )}
                <button
                  className="outline"
                  disabled={busy}
                  aria-label={(f.version ? "Edit " : "Resume ") + f.name}
                  onClick={() => edit(f.slug, "Portal setup")}
                >
                  <PencilLine size={15} />
                  {f.version ? "Edit" : "Resume"}
                </button>
              </div>
            </article>
          ))}
          {!forms.length && (
            <div className="empty-state">
              No matching forms.
              <button
                className="outline"
                onClick={() => {
                  search("");
                  set("All");
                }}
              >
                Clear filters
              </button>
            </div>
          )}
        </section>
        <div className="work-side">
          <section className="card tint">
            <h2>
              <Users size={18} />
              Team access
            </h2>
            <div className="row spread">
              <span>Verified members</span>
              <strong>{verified}</strong>
            </div>
            <progress
              aria-label="Verified members"
              max={members.length || 1}
              value={verified}
            />
            <p>
              {pending
                ? pending + " awaiting verification"
                : "Everyone with active access is verified."}
            </p>
            <button className="plain link" onClick={() => select("Team")}>
              Manage team <ArrowRight size={16} />
            </button>
          </section>
          <section className="card">
            <h2>
              <ClipboardCheck size={18} />
              Setup checks
            </h2>
            <p>{me.forms.find((f) => f.slug === me.form)?.name}</p>
            <button className="outline" onClick={() => select("Readiness")}>
              Check readiness <ArrowRight size={16} />
            </button>
          </section>
        </div>
      </div>
    </>
  );
}
