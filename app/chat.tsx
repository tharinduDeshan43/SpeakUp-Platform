"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowDown, FileText, MessageCircle, RefreshCw } from "lucide-react";
import { chatKinds, reporterKinds, type ChatMessage } from "../shared/chat";
import { api } from "./ui";

type Props = {
  active: boolean;
  select: (active: boolean) => void;
  snapshot: {
    ref: string;
    chatTag?: string;
    messages?: ChatMessage[];
    entries?: ChatMessage[];
  };
  mailbox?: { slug: string; form: string; secret: string };
  onLost: () => void;
  children?: ReactNode;
};
function historyOf(snapshot: Props["snapshot"]) {
  return (
    snapshot.messages ??
    snapshot.entries?.filter((x) => chatKinds.includes(x.kind)) ??
    []
  );
}
function stamp(when: string) {
  return new Date(when).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function LiveChat({
  snapshot,
  mailbox,
  onLost,
  children,
  active,
  select,
}: Props) {
  const [messages, setMessages] = useState(() => historyOf(snapshot));
  const [seen, setSeen] = useState(messages.length);
  const [status, show] = useState("Connecting");
  const [unread, mark] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const retry = useRef<() => void>(() => {});
  const pinned = useRef(true);
  const reporter = !!mailbox;
  function bottom() {
    const log = list.current;
    if (log) log.scrollTop = log.scrollHeight;
    pinned.current = true;
    mark(0);
  }
  useEffect(() => {
    if (!active) return;
    setSeen(messages.length);
    if (pinned.current) bottom();
  }, [active, messages]);
  useEffect(() => {
    if (active) {
      bottom();
      if (status === "Live updates" || status === "Connecting") retry.current();
    }
  }, [active]);
  useEffect(() => {
    let thread = historyOf(snapshot);
    setMessages(thread);
    pinned.current = true;
    mark(0);
    if (!snapshot.chatTag) {
      show("Manual refresh");
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pending: AbortController | undefined;
    let stopped = false;
    let lastChange = Date.now(),
      failures = 0;
    const body = { ...mailbox, ref: snapshot.ref, tag: snapshot.chatTag };
    function schedule(delay: number) {
      clearTimeout(timer);
      if (!stopped && !document.hidden) timer = setTimeout(check, delay);
    }
    async function check() {
      if (stopped || pending || document.hidden) return;
      const abort = new AbortController();
      pending = abort;
      const timeout = setTimeout(() => abort.abort(), 12000);
      try {
        const cursor = { count: thread.length, last: thread.at(-1)?.id ?? "" };
        const data = await api("chat", { ...body, cursor }, abort.signal);
        if (stopped || pending !== abort) return;
        if (!Array.isArray(data.messages)) throw Error("Unavailable");
        if (data.reset || data.messages.length) {
          thread = data.reset ? data.messages : [...thread, ...data.messages];
          if (!pinned.current && !data.reset)
            mark((n) => n + data.messages.length);
          setMessages(thread);
          lastChange = Date.now();
        }
        show("Live updates");
        failures = 0;
        const idle = Date.now() - lastChange;
        schedule(idle < 60000 ? 1600 : idle < 180000 ? 3500 : 8000);
      } catch (e: any) {
        if (stopped || pending !== abort) return;
        if ([401, 403, 404].includes(e?.status)) {
          stopped = true;
          setMessages([]);
          onLost();
          return;
        }
        show(e?.status === 429 ? "Updates paused" : "Reconnecting");
        schedule(
          e?.status === 429 ? 60000 : Math.min(30000, 2000 * 2 ** failures++),
        );
      } finally {
        clearTimeout(timeout);
        if (pending === abort) pending = undefined;
      }
    }
    function resume() {
      if (stopped) return;
      clearTimeout(timer);
      if (document.hidden) {
        pending?.abort();
        pending = undefined;
        show("Paused");
      } else if (!pending) {
        lastChange = Date.now();
        void check();
      }
    }
    retry.current = resume;
    show("Connecting");
    schedule(650);
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", resume);
    return () => {
      stopped = true;
      clearTimeout(timer);
      pending?.abort();
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", resume);
    };
  }, [snapshot]);
  const unseen = Math.max(0, messages.length - seen);
  return (
    <>
      <div
        className="conversation-nav"
        role="group"
        aria-label={reporter ? "Mailbox views" : "Case views"}
      >
        <button
          type="button"
          aria-pressed={!active}
          aria-controls="case-overview"
          onClick={() => select(false)}
        >
          <FileText aria-hidden size={17} />
          {reporter ? "My report" : "Case details"}
        </button>
        <button
          type="button"
          aria-pressed={active}
          aria-controls="reporter-chat"
          aria-label="Live chat"
          aria-describedby="chat-updates"
          onClick={() => select(true)}
        >
          <MessageCircle aria-hidden size={17} />
          Live chat
          <span id="chat-updates" role="status" aria-atomic="true">
            {!active && unseen > 0 ? unseen + " new" : ""}
          </span>
        </button>
      </div>
      <section
        className="case-chat"
        id="reporter-chat"
        aria-label="Live chat"
        hidden={!active}
      >
        <div className="chat-head">
          <h3>
            <MessageCircle aria-hidden size={19} />
            {reporter ? "Case team" : "Reporter conversation"}
          </h3>
          <span
            role="status"
            className={status === "Live updates" ? "online" : ""}
          >
            {status}
          </span>
        </div>
        <p className="chat-help">
          {reporter
            ? "Only you and the authorised case team can read this conversation."
            : "Shared with the reporter and authorised case team. Internal notes stay private."}
        </p>
        {(status === "Reconnecting" || status === "Updates paused") && (
          <button
            type="button"
            className="outline"
            onClick={() => retry.current()}
          >
            <RefreshCw size={15} />
            Retry connection
          </button>
        )}
        <div
          className="chat-log"
          role="log"
          aria-label="Conversation"
          aria-live="polite"
          aria-relevant="additions"
          tabIndex={0}
          ref={list}
          onScroll={(e) => {
            const el = e.currentTarget;
            pinned.current =
              el.scrollHeight - el.clientHeight - el.scrollTop < 36;
            if (pinned.current) mark(0);
          }}
        >
          {!messages.length && (
            <p className="chat-empty">
              {reporter
                ? "Send a message to the case team. Replies will appear here."
                : "No messages yet. Write to the reporter below."}
            </p>
          )}
          {messages.map((m) => {
            const fromReporter = reporterKinds.includes(m.kind);
            const outgoing = fromReporter === reporter;
            const label = fromReporter
              ? reporter
                ? "You"
                : "Reporter"
              : "Case team";
            return (
              <article
                key={m.id}
                className={"chat-bubble" + (outgoing ? " outgoing" : "")}
              >
                <header>
                  <strong>{label}</strong>
                  <time dateTime={m.created}>{stamp(m.created)}</time>
                </header>
                {!["Reply", "Message"].includes(m.kind) && (
                  <b className="chat-kind">{m.kind}</b>
                )}
                <div>{m.text}</div>
              </article>
            );
          })}
        </div>
        {!!unread && (
          <button type="button" className="outline chat-latest" onClick={bottom}>
            <ArrowDown size={15} />
            {unread} new {unread === 1 ? "message" : "messages"}
          </button>
        )}
        {children}
      </section>
    </>
  );
}
