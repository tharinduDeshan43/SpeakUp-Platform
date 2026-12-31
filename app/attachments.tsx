"use client";
import { useState } from "react";
import {
  CheckCircle2,
  CloudUpload,
  Download,
  FileAudio,
  FileImage,
  FileText,
  FileVideo,
  LockKeyhole,
  Paperclip,
  X,
} from "lucide-react";
import {
  assetAccept,
  assetTypes,
  caseCount,
  caseLimit,
  displayBytes,
  fileLimit,
  type Asset,
} from "../shared/assets";
import { date, useJob } from "./ui";

type Sender = (
  base64: string,
) => Promise<{ scanState?: Asset["scanState"]; duplicate?: boolean }>;
type Selection = {
  files: File[];
  setFiles: (files: File[]) => void;
  disabled: boolean;
  ready: boolean;
};

export function FilePicker({ files, setFiles, disabled, ready }: Selection) {
  const [error, fail] = useState("");
  const [drag, highlight] = useState(false);
  function add(list: FileList | null) {
    if (!list || disabled) return;
    const next = [...files];
    const errors = new Set<string>();
    for (const file of Array.from(list)) {
      if (!file.size || file.size > fileLimit) {
        errors.add("Choose non-empty files up to 5 MB each.");
        continue;
      }
      if (
        !assetAccept
          .split(",")
          .some((ext) => file.name.toLowerCase().endsWith(ext))
      ) {
        errors.add("Choose one of the supported formats.");
        continue;
      }
      if (
        next.some(
          (x) =>
            x.name === file.name &&
            x.size === file.size &&
            x.lastModified === file.lastModified,
        )
      ) {
        errors.add("That file is already selected.");
        continue;
      }
      if (
        next.length >= caseCount ||
        next.reduce((sum, x) => sum + x.size, 0) + file.size > caseLimit
      ) {
        errors.add("Choose up to 10 files and 25 MB in total.");
        break;
      }
      next.push(file);
    }
    setFiles(next);
    fail([...errors].join(" "));
  }
  return (
    <div className="asset-pick">
      <label
        className={"asset-drop" + (drag ? " is-over" : "")}
        onDragOver={(e) => {
          e.preventDefault();
          highlight(true);
        }}
        onDragLeave={() => highlight(false)}
        onDrop={(e) => {
          e.preventDefault();
          highlight(false);
          add(e.dataTransfer.files);
        }}
      >
        <input
          type="file"
          multiple
          aria-label="Choose evidence files"
          accept={assetAccept}
          disabled={disabled}
          onChange={(e) => {
            add(e.currentTarget.files);
            e.currentTarget.value = "";
          }}
        />
        <CloudUpload size={26} aria-hidden />
        <span>
          <b>Choose files</b> or drop them here
        </span>
        <small>PDF, JPG, PNG, WebP, MP4, WebM or OGG</small>
        <small>5 MB per file · 10 files or 25 MB per case</small>
      </label>
      {files.map((file, i) => (
        <div className="asset-line" key={i}>
          <Paperclip size={17} aria-hidden />
          <div>
            <b>{file.name}</b> <small>{displayBytes(file.size)}</small>
          </div>
          <button
            type="button"
            className="outline"
            disabled={disabled}
            aria-label={"Remove " + file.name}
            onClick={() => {
              setFiles(files.filter((_, n) => n !== i));
              fail("");
            }}
          >
            <X size={17} />
          </button>
        </div>
      ))}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <small>
        Only you see the original filename. Check the contents and metadata for
        names, faces or locations that could identify you.
      </small>
      {!ready && (
        <div className="asset-note">
          <LockKeyhole size={16} aria-hidden />
          <span>
            The scanner is offline. Uploaded files stay encrypted and locked
            until they pass a scan.
          </span>
        </div>
      )}
    </div>
  );
}

// Send each file separately. One failed attachment must never resubmit the report.
export async function sendFiles(
  files: File[],
  send: Sender,
  progress: (msg: string) => void,
) {
  let pending = 0,
    duplicates = 0;
  const failed: File[] = [];
  const problems: string[] = [];
  for (const [index, file] of files.entries()) {
    progress("Uploading file " + (index + 1) + " of " + files.length + "…");
    try {
      const base64 = await new Promise<string>((ok, bad) => {
        const reader = new FileReader();
        reader.onload = () => ok(String(reader.result).split(",")[1]);
        reader.onerror = reader.onabort = bad;
        reader.readAsDataURL(file);
      });
      const result = await send(base64);
      if (result.scanState === "blocked") {
        problems.push(file.name + " was blocked by the scanner.");
        continue;
      }
      if (result.duplicate) duplicates++;
      if (result.scanState === "pending") pending++;
    } catch (e: any) {
      failed.push(file);
      problems.push(
        file.name +
          " — " +
          (e.status
            ? e.message
            : "Upload could not be confirmed. Check the file list before trying again."),
      );
    }
  }
  const summary = [
    files.length > problems.length ? "Evidence stored." : "",
    pending ? pending + " awaiting scan." : "",
    duplicates ? duplicates + " already on file." : "",
  ]
    .filter(Boolean)
    .join(" ");
  progress("");
  return { summary, failed, problems };
}

export function Upload({
  send,
  ready,
  onStored,
  initial = [],
}: {
  send: Sender;
  ready: boolean;
  onStored: () => Promise<unknown>;
  initial?: File[];
}) {
  const [files, setFiles] = useState<File[]>(initial),
    [status, progress] = useState(""),
    [problems, fail] = useState<string[]>([]);
  const [busy, wait] = useState(false);
  return (
    <div className="asset-pick">
      <FilePicker
        files={files}
        setFiles={setFiles}
        ready={ready}
        disabled={busy}
      />
      <div>
        <button
          type="button"
          onClick={async () => {
            wait(true);
            fail([]);
            try {
              const r = await sendFiles(files, send, progress);
              setFiles(r.failed);
              fail(r.problems);
              progress(r.summary);
              if (r.failed.length < files.length)
                await onStored().catch(() =>
                  fail([...r.problems, "Refresh to see the latest file list."]),
                );
            } finally {
              wait(false);
            }
          }}
          disabled={busy || !files.length}
        >
          <CloudUpload size={17} />
          Upload evidence
        </button>
      </div>
      <div aria-live="polite">
        {status && <p className={busy ? "" : "success"}>{status}</p>}
        {problems.map((p, i) => (
          <p key={i} className="error" role="alert">
            {p}
          </p>
        ))}
      </div>
    </div>
  );
}

const icons = {
  Documents: FileText,
  Images: FileImage,
  Videos: FileVideo,
  Audio: FileAudio,
};
export function FileList({
  files,
  download,
}: {
  files: Asset[];
  download?: (id: string) => Promise<{ base64: string }>;
}) {
  const [filter, select] = useState("All");
  const j = useJob();
  if (!files?.length) return null;
  const groups = [...new Set(files.map((f) => assetTypes[f.mime][2]))];
  return (
    <div className="asset-list">
      <div className="spread row">
        <strong>
          {files.length} {files.length === 1 ? "file" : "files"} ·{" "}
          {displayBytes(files.reduce((sum, f) => sum + f.size, 0))}
        </strong>
        {groups.length > 1 && (
          <select
            value={filter}
            aria-label="Filter files by type"
            onChange={(e) => select(e.target.value)}
          >
            <option value="All">All file types</option>
            {groups.map((group) => (
              <option key={group}>{group}</option>
            ))}
          </select>
        )}
      </div>
      {files
        .filter((f) => filter === "All" || filter === assetTypes[f.mime][2])
        .map((f) => {
          const [format, ext, group] = assetTypes[f.mime],
            Icon = icons[group],
            clean = f.scanState === "clean";
          return (
            <div className="asset-line" key={f.id}>
              <span data-kind={group}>
                <Icon size={21} aria-hidden />
              </span>
              <div>
                <b>
                  {format} · {displayBytes(f.size)}
                </b>
                <small>
                  {download
                    ? (f.source === "reporter"
                        ? "Reporter"
                        : f.source === "staff"
                          ? "Case team"
                          : "Original") + " · "
                    : ""}
                  {date(f.created)} · {f.id.slice(0, 8)}
                </small>
                <span className={"asset-state " + f.scanState}>
                  {clean ? (
                    <CheckCircle2 size={14} />
                  ) : (
                    <LockKeyhole size={14} />
                  )}
                  {clean
                    ? "Scan passed"
                    : f.scanState === "blocked"
                      ? "Blocked"
                      : "Awaiting scan"}
                </span>
                {download && f.checksum && (
                  <details>
                    <summary>SHA-256</summary>
                    <code>{f.checksum}</code>
                  </details>
                )}
              </div>
              {download && clean && (
                <button
                  type="button"
                  className="outline"
                  disabled={j.busy}
                  aria-label={"Download " + format + " " + f.id.slice(0, 8)}
                  onClick={() =>
                    j.run(async () => {
                      const { base64 } = await download(f.id);
                      const url = URL.createObjectURL(
                        new Blob(
                          [
                            Uint8Array.from(atob(base64), (c) =>
                              c.charCodeAt(0),
                            ),
                          ],
                          { type: "application/octet-stream" },
                        ),
                      );
                      const link = document.createElement("a");
                      link.href = url;
                      link.download = "evidence-" + f.id + "." + ext;
                      link.click();
                      setTimeout(() => URL.revokeObjectURL(url), 30000);
                    })
                  }
                >
                  <Download size={17} />
                  Download
                </button>
              )}
            </div>
          );
        })}
      {j.feedback}
    </div>
  );
}
