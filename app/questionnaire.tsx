"use client";

import { useRef, useState, type FormEvent } from "react";
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  CircleAlert,
  CircleHelp,
  KeyRound,
  LockKeyhole,
  ShieldCheck,
} from "lucide-react";
import { api, here, Logo, Submit, useData, useJob } from "./ui";

const meanings = [
  "Strongly disagree",
  "Disagree",
  "Neutral",
  "Agree",
  "Strongly agree",
];
type Survey = {
  title: string;
  type: "Exit" | "Survey";
  questions: string[];
  minimum: number;
  codesRequired: boolean;
};

function SurveyArt() {
  return (
    <svg
      className="survey-art"
      viewBox="0 0 288 148"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="surveyChat" x1="0" x2=".5" y2="1">
          <stop stopColor="#ad98ff" />
          <stop offset="1" stopColor="#5835d9" />
        </linearGradient>
        <linearGradient id="surveyNote" x2=".2" y2="1">
          <stop stopColor="#fff" />
          <stop offset="1" stopColor="#f0edff" />
        </linearGradient>
        <linearGradient id="surveyStar" x2=".25" y2="1">
          <stop stopColor="#ffda78" />
          <stop offset="1" stopColor="#ffa82f" />
        </linearGradient>
      </defs>
      <ellipse
        cx="132"
        cy="79"
        rx="122"
        ry="48"
        transform="rotate(-13 132 79)"
        stroke="#dcd5ff"
        strokeDasharray="4 5"
      />
      <g transform="rotate(-10 88 65)">
        <path
          d="M32 47Q32 25 54 25H130Q151 25 151 47V79Q151 100 130 100H80L51 120L53 100Q32 100 32 79Z"
          fill="#5532bc"
        />
        <path
          d="M32 42Q32 20 54 20H130Q151 20 151 42V74Q151 95 130 95H80L51 115L53 95Q32 95 32 74Z"
          fill="url(#surveyChat)"
        />
        <path
          d="M59 46H117M59 62H92"
          stroke="#fff"
          opacity=".94"
          strokeWidth="7"
          strokeLinecap="round"
        />
      </g>
      <g transform="rotate(7 175 94)">
        <path
          d="M98 78Q98 61 115 61H227Q244 61 244 78V103Q244 120 227 120H217L219 137L193 120H115Q98 120 98 103Z"
          fill="#c6baff"
        />
        <path
          d="M98 73Q98 56 115 56H227Q244 56 244 73V98Q244 115 227 115H217L219 132L193 115H115Q98 115 98 98Z"
          fill="url(#surveyNote)"
          stroke="#e1dcff"
        />
        {[130, 171, 212].map((x) => (
          <path
            key={x}
            transform={"translate(" + x + " 85)"}
            d="M0 -15L5 -5L16 -4L8 4L10 15L0 10L-10 15L-8 4L-16 -4L-5 -5Z"
            fill="url(#surveyStar)"
            stroke="#ffbc4a"
            strokeWidth="2"
            strokeLinejoin="round"
          />
        ))}
      </g>
      <path
        d="M190 12Q191 27 205 28Q191 29 190 44Q189 29 175 28Q189 27 190 12M266 81Q267 90 276 91Q267 92 266 101Q265 92 256 91Q265 90 266 81"
        fill="#9070ff"
      />
      <circle cx="233" cy="40" r="4" fill="#ffb745" />
      <circle cx="25" cy="114" r="5" fill="#c2b1ff" />
    </svg>
  );
}

function Question({
  statement,
  index,
  score,
  rate,
  required,
  busy,
}: {
  statement: string;
  index: number;
  score?: number;
  rate: (n: number) => void;
  required: boolean;
  busy: boolean;
}) {
  return (
    <fieldset
      disabled={busy}
      className="survey-question"
      aria-invalid={required}
      aria-describedby={required ? "missing-" + index : undefined}
    >
      <legend>
        <span className="rating-title">
          <span className={score ? "rated" : ""} aria-hidden="true">
            {score ? <Check size={15} /> : index + 1}
          </span>
          {statement}
        </span>
      </legend>
      <div className="rating-row">
        {meanings.map((label, i) => (
          <label key={label}>
            <input
              type="radio"
              name={"question-" + index}
              value={i + 1}
              checked={score === i + 1}
              required
              onChange={() => rate(i + 1)}
            />
            <span className="rating-num">{i + 1}</span>
            <span className="rating-name">{label}</span>
          </label>
        ))}
      </div>
      <div className="rating-caption" aria-hidden="true">
        <span>{meanings[0]}</span>
        <span>{meanings[4]}</span>
      </div>
      {required && (
        <p className="survey-error" id={"missing-" + index}>
          Choose a rating for this statement.
        </p>
      )}
    </fieldset>
  );
}

// Match the 24-byte base64url tokens issued by campaigns. Only submission
// can confirm that a well-formed code belongs to this survey and is unused.
function formatProblem(code: string) {
  if (!code.trim())
    return "Enter the participation code from your survey organizer.";
  if (!/^[A-Za-z0-9_-]{32}$/.test(code.trim()))
    return "Paste the full 32-character code your organizer gave you. The response count won’t work here.";
  return "";
}

function ResponseForm({
  slug,
  id,
  survey,
}: {
  slug: string;
  id: string;
  survey: Survey;
}) {
  const [scores, setScores] = useState<number[]>(() =>
    survey.questions.map(() => 0),
  );
  const [code, setCode] = useState("");
  const [codeIssue, setCodeIssue] = useState("");
  const [showMissing, markMissing] = useState(false);
  const [done, finish] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const job = useJob();
  const answered = scores.filter(Boolean).length;
  const total = scores.length;

  function flagCode(problem: string) {
    setCodeIssue(problem);
    input.current?.focus({ preventScroll: true });
    input.current?.scrollIntoView({ block: "center" });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (job.busy) return;
    if (survey.codesRequired && formatProblem(code)) {
      flagCode(formatProblem(code));
      return;
    }
    if (answered !== total) {
      markMissing(true);
      const first = event.currentTarget.querySelector<HTMLInputElement>(
        'input[name="question-' + scores.indexOf(0) + '"]',
      );
      first?.focus({ preventScroll: true });
      first?.scrollIntoView({ block: "center" });
      return;
    }
    void job.run(async () => {
      try {
        await api("response", {
          slug,
          id,
          scores,
          ...(survey.codesRequired ? { code: code.trim() } : {}),
        });
      } catch (e: any) {
        if (survey.codesRequired && e.status === 409) {
          flagCode(
            "This code is invalid or already used. Check your invitation or ask the organizer for an unused code. Your ratings are still here.",
          );
          return;
        }
        throw e;
      }
      setCode("");
      setScores([]);
      finish(true);
      window.scrollTo(0, 0);
    });
  }

  if (done)
    return (
      <div className="card survey-thanks" role="status">
        <span>
          <CheckCircle2 size={36} />
        </span>
        <h2>Your feedback was received.</h2>
        <p>Thank you for taking part. You can close this page now.</p>
      </div>
    );

  return (
    <form noValidate className="survey-response" onSubmit={submit}>
      {survey.codesRequired && (
        <div className="card participation">
          <div className="code-heading">
            <span className="tile">
              <KeyRound size={20} />
            </span>
            <div>
              <label htmlFor="survey-code">Single-use participation code</label>
              <p id="code-instructions">
                Use the 32-character code supplied by your survey organizer.
              </p>
            </div>
          </div>
          <input
            name="code"
            id="survey-code"
            ref={input}
            placeholder="Paste your code here"
            value={code}
            autoComplete="off"
            spellCheck={false}
            autoCapitalize="none"
            required
            readOnly={job.busy}
            aria-describedby={
              codeIssue ? "code-instructions code-issue" : "code-instructions"
            }
            aria-invalid={!!codeIssue}
            onChange={(e) => {
              setCode(e.target.value);
              setCodeIssue("");
            }}
          />
          {codeIssue && (
            <p role="alert" id="code-issue" className="survey-error">
              <CircleAlert size={16} />
              {codeIssue}
            </p>
          )}
          <div className="code-help">
            <small aria-label="Code length">{code.trim().length} / 32</small>
            <details>
              <summary>
                <CircleHelp size={15} />
                Where can I find my code?
              </summary>
              <p>
                Check the invitation or printed slip you received. If you only
                have a survey link, ask the person who shared it for your code.
                Each code works once for this survey.
              </p>
            </details>
          </div>
        </div>
      )}
      <div className="card question-sheet">
        <div className="survey-progress">
          <div>
            <h2>Your ratings</h2>
            <span aria-live="polite">
              {answered} of {total} answered
            </span>
          </div>
          <progress
            aria-label="Statements answered"
            value={answered}
            max={total}
            className="readiness-meter"
          />
        </div>
        {survey.questions.map((q, i) => (
          <Question
            key={i}
            busy={job.busy}
            index={i}
            statement={q}
            score={scores[i]}
            required={showMissing && !scores[i]}
            rate={(n) =>
              setScores((prev) => prev.map((old, k) => (k === i ? n : old)))
            }
          />
        ))}
        {showMissing && answered < total && (
          <p role="alert" className="survey-error">
            Rate each statement before submitting.
          </p>
        )}
        {job.error && job.feedback}
        <div className="survey-send">
          <span>
            <LockKeyhole size={16} />
            Anonymous response
          </span>
          <Submit busy={job.busy}>Submit feedback</Submit>
        </div>
      </div>
    </form>
  );
}

export function Questionnaire({ slug, id }: { slug: string; id: string }) {
  const { data, state } = useData("response", { slug, id });
  const report = here("/" + slug);
  return (
    <div className="survey-page">
      <header>
        <div>
          <Logo href={report} />
          <span>
            <ShieldCheck size={17} />
            Anonymous feedback
          </span>
        </div>
      </header>
      <main>
        {!data ? (
          <div className="card survey-thanks">{state}</div>
        ) : (
          <div className="survey-layout">
            <div className="survey-intro">
              <SurveyArt />
              <span className="survey-type">
                {data.type === "Exit" ? "Exit survey" : "Employee survey"}
              </span>
              <h1>{data.title}</h1>
              <p className="survey-tip">
                Choose one rating for each statement, from strongly disagree to
                strongly agree.
              </p>
            </div>
            <ResponseForm key={id} slug={slug} id={id} survey={data} />
            <aside className="survey-privacy">
              <h2>
                <LockKeyhole size={16} />
                How your feedback is shared
              </h2>
              <p>
                We don’t ask for your name or contact details. Only group
                averages are shared, after the survey closes with at least{" "}
                <strong>{data.minimum} responses</strong>.
              </p>
            </aside>
          </div>
        )}
        <a className="quiet-link separate-report" href={report}>
          Report misconduct separately <ArrowUpRight size={16} />
        </a>
      </main>
    </div>
  );
}
