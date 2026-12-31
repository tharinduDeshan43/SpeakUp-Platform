"use client";
import { useState, useEffect, type ReactNode, type FormEvent } from "react";
import { ShieldCheck, LoaderCircle, ArrowRight } from "lucide-react";
import { uploadPartLength } from "../shared/assets";
export type Origins = {
  market: string;
  staff: string;
  portal: string;
  platform: string;
};
// Only the dedicated Virtualmin test bundle defines this flag.
declare const __SPEAK_TEST_ROOT__: string;
export const previewRoot =
  typeof __SPEAK_TEST_ROOT__ === "string" ? __SPEAK_TEST_ROOT__ : "";
export const surfaceRoot = previewRoot
  ? previewRoot +
    "/" +
    window.location.pathname.slice(previewRoot.length + 1).split("/")[0]
  : "";
export const here = (path: string) => surfaceRoot + path;
export async function api(op: string, b: any = {}, signal?: AbortSignal) {
  const upload = (op === "case" || op === "mail") && b.action === "upload";
  if (previewRoot && upload && b.base64.length > uploadPartLength) {
    const { base64, ...metadata } = b;
    let id: string | undefined;
    for (let offset = 0; offset < base64.length; offset += uploadPartLength) {
      const part = { id, offset, total: base64.length };
      const chunk = base64.slice(offset, offset + uploadPartLength);
      const result = await request(
        op,
        { ...metadata, part, base64: chunk },
        true,
      );
      if (offset + chunk.length === base64.length) return result;
      id = result.uploadId;
    }
  }
  return request(op, b, upload, signal);
}
async function request(
  op: string,
  b: any,
  upload: boolean,
  signal?: AbortSignal,
) {
  const r = await fetch(here("/api/" + op), {
    signal,
    method: "POST",
    headers: previewRoot
      ? { "X-Speak": "1" }
      : { "Content-Type": "application/json", "X-Speak": "1" },
    body: previewRoot
      ? new URLSearchParams({ payload: JSON.stringify(b) })
      : JSON.stringify(b),
    cache: "no-store",
    referrerPolicy: "no-referrer",
  });
  const d = await r.json().catch(() => null);
  if (
    r.status === 401 &&
    op !== "me" &&
    op !== "login" &&
    op !== "mail" &&
    op !== "chat"
  )
    window.location.replace(here("/"));
  if (upload && r.ok) {
    const next = b.part && b.part.offset + b.base64.length;
    const confirmed =
      next && next < b.part.total
        ? typeof d?.uploadId === "string" &&
          !!d.uploadId &&
          (!b.part.id || b.part.id === d.uploadId) &&
          d.next === next
        : typeof d?.id === "string" &&
          !!d.id &&
          ["pending", "clean", "blocked"].includes(d.scanState);
    if (!confirmed)
      throw Object.assign(
        new Error(
          "No upload receipt. Refresh the file list before trying again.",
        ),
        { status: 502 },
      );
  }
  if (!d || typeof d !== "object") {
    const message =
      upload && r.status === 403
        ? "The host refused this upload (HTTP 403). Refresh the file list and contact support if it is missing."
        : upload && r.status === 413
          ? "The host rejected the file size (HTTP 413). Try a smaller file."
          : "Unexpected server response (HTTP " +
            r.status +
            "). Refresh before trying again.";
    throw Object.assign(new Error(message), { status: r.status || 502 });
  }
  if (!r.ok)
    throw Object.assign(new Error(d.error || "Action failed. Retry."), {
      status: r.status,
      field: d.field,
    });
  if (previewRoot && op === "qr") {
    const { default: QR } = await import("qrcode");
    const target = new URL(d.url);
    if (target.origin !== "http://127.0.0.3:45102")
      throw new Error("Unknown reporting site.");
    d.url = window.location.origin + previewRoot + "/report" + target.pathname;
    d.image = await QR.toDataURL(d.url, { width: 420, margin: 4 });
  }
  if (op !== "chat") window.dispatchEvent(new Event("speak-session"));
  return d;
}
export function useJob() {
  const [busy, set] = useState(false),
    [msg, say] = useState(""),
    [error, fail] = useState("");
  async function run(fn: () => Promise<any>, success = "") {
    if (busy) return;
    set(true);
    say("");
    fail("");
    try {
      await fn();
      say(success);
    } catch (e: any) {
      fail(
        e.status
          ? e.message
          : "Connection failed. Check your network and retry.",
      );
    } finally {
      set(false);
    }
  }
  return {
    busy,
    run,
    error,
    clearFeedback() {
      say("");
      fail("");
    },
    feedback: (
      <div aria-live="polite" className="feedback">
        {busy ? (
          <span>
            <LoaderCircle className="spin" /> Working…
          </span>
        ) : error ? (
          <p role="alert" className="error">
            {error}
          </p>
        ) : msg ? (
          <p className="success">{msg}</p>
        ) : null}
      </div>
    ),
  };
}
export function useData(op: string, b: any = {}, enabled = true) {
  const [data, set] = useState<any>(null);
  const job = useJob();
  const reload = async () => set(await api(op, b));
  useEffect(() => {
    if (enabled) void job.run(reload);
  }, [op, JSON.stringify(b), enabled]);
  useEffect(() => {
    if (!enabled || !["case", "readiness", "campaigns", "ethics"].includes(op))
      return;
    const refresh = () => void job.run(reload);
    window.addEventListener("workspace-refresh", refresh);
    return () => window.removeEventListener("workspace-refresh", refresh);
  });
  return {
    data,
    reload,
    ...job,
    state: (
      <>
        {job.feedback}
        {job.error && <button onClick={() => job.run(reload)}>Retry</button>}
      </>
    ),
  };
}
export const fd = (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  return Object.fromEntries(new FormData(e.currentTarget)) as Record<
    string,
    string
  >;
};
export const date = (v: string) =>
  new Date(v).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
export function keygen() {
  return btoa(
    String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24))),
  )
    .replaceAll("/", "_")
    .replaceAll("+", "-");
}
export function Logo({ href = here("/") }: { href?: string }) {
  return (
    <a className="logo" href={href} aria-label="SpeakUp home">
      <svg width="37" height="39" viewBox="0 0 40 42" fill="none" aria-hidden>
        <path d="M20 1 38 8v11q0 14-18 22Q2 33 2 19V8Z" fill="#6844ef" />
        <path d="M2 8 20 1l18 7-18 7Z" fill="#906dff" />
        <path
          d="M10 15a4 4 0 0 1 4-4h12a4 4 0 0 1 4 4v7a4 4 0 0 1-4 4h-6l-6 5v-5a4 4 0 0 1-4-4Z"
          fill="white"
        />
        <path
          d="m15.5 18 3 3 6-6"
          stroke="#6944eb"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span>
        Speak<span>Up</span>
      </span>
    </a>
  );
}
export function Field({ label, name, options, area, optional, ...p }: any) {
  return (
    <label>
      {label}
      {options ? (
        <select name={name} required={!optional} {...p}>
          {options.map((o: any) => (
            <option key={o.id ?? o} value={o.id ?? o}>
              {o.name ?? o}
            </option>
          ))}
        </select>
      ) : area ? (
        <textarea rows={4} name={name} required={!optional} {...p} />
      ) : (
        <input name={name} required={!optional} {...p} />
      )}
    </label>
  );
}
export function Check({ children, ...props }: any) {
  return (
    <label className="check">
      <input type="checkbox" {...props} />
      {children}
    </label>
  );
}
export function Submit({
  busy,
  disabled = false,
  children,
}: {
  busy: boolean;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button disabled={busy || disabled} aria-busy={busy} type="submit">
      {busy ? (
        <>
          <LoaderCircle size={17} className="spin" />
          Working…
        </>
      ) : (
        <>
          {children}
          <ArrowRight size={17} />
        </>
      )}
    </button>
  );
}
export function download(name: string, text: string, type = "text/plain") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
export function csv(name: string, rows: any[]) {
  const headers = Object.keys(rows[0] || {});
  const safe = (v: unknown) =>
    '"' +
    String(v ?? "")
      .replace(/^[\s]*[=+@-]/, "'$&")
      .replaceAll('"', '""') +
    '"';
  download(
    name + ".csv",
    [headers, ...rows.map((r) => headers.map((h) => r[h]))]
      .map((a) => a.map(safe).join(","))
      .join("\r\n"),
    "text/csv",
  );
}
