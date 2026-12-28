"use client";
import { useId, type ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { Logo, previewRoot } from "./ui";

const colors = {
  web: ["#bcabff", "#805afb", "#4926c7"],
  company: ["#9eddff", "#538cfa", "#2443b9"],
  report: ["#88efdc", "#23b8aa", "#006977"],
  admin: ["#ffd5a2", "#ff9262", "#ce4934"],
};
type Kind = keyof typeof colors;

function Tower({
  x,
  y,
  floors,
  face,
  side,
  roof,
}: {
  x: number;
  y: number;
  floors: number;
  face: string;
  side: string;
  roof: string;
}) {
  const h = floors * 10 + 9;
  return (
    <g transform={"translate(" + x + " " + y + ")"}>
      <path fill={side} d={"M0 0l32 13v" + h + "l-32 -13z"} />
      <path fill={face} d={"M32 13l32 -13v" + h + "l-32 13z"} />
      <path fill={roof} d="M0 0l32 -13 32 13 -32 13z" />
      <path fill="white" opacity=".6" d="M10 0l22 -9 22 9 -22 9z" />
      {Array.from({ length: floors }, (_, i) => (
        <g key={i} transform={"translate(0 " + (6 + 10 * i) + ")"}>
          {[5, 14, 23].map((k) => (
            <g key={k}>
              <rect
                transform="skewY(22)"
                x={k}
                width="5"
                height="6"
                rx=".8"
                fill="#203d9b"
                opacity=".55"
              />
              <rect
                transform="translate(64) skewY(-22)"
                x={-k - 5}
                width="5"
                height="6"
                rx=".8"
                fill="white"
                opacity=".83"
              />
            </g>
          ))}
        </g>
      ))}
    </g>
  );
}

export function WorkspaceArt({ kind }: { kind: Kind }) {
  const id = "art" + useId().replace(/[^a-z0-9]/gi, "");
  const [light, mid, dark] = colors[kind];
  const [face, side, roof, shadow] = ["a", "b", "c", "d"].map(
    (key) => "url(#" + id + key + ")",
  );
  return (
    <svg
      className="work-art"
      viewBox="0 0 260 180"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        {[
          [light, mid, dark],
          [mid, dark, dark],
          ["#fff", "#fff", light],
        ].map(([a, b, c], i) => (
          <linearGradient key={i} id={id + "abc"[i]} x2=".68" y2="1">
            <stop stopColor={a} />
            <stop offset=".58" stopColor={b} />
            <stop offset="1" stopColor={c} />
          </linearGradient>
        ))}
        <radialGradient id={id + "d"}>
          <stop stopColor={dark} stopOpacity=".28" />
          <stop offset="1" stopColor={mid} stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="130" cy="89" r="73" fill={light} opacity=".23" />
      <circle
        cx="130"
        cy="89"
        r="81"
        fill="none"
        stroke={mid}
        opacity=".19"
        strokeDasharray="3 6"
      />
      <ellipse cx="130" cy="150" rx="82" ry="15" fill={shadow} />
      {[
        [44, 64, 1],
        [197, 37, 0.8],
        [210, 110, 0.55],
        [64, 133, 0.54],
      ].map(([x, y, s]) => (
        <path
          key={x}
          transform={"translate(" + x + " " + y + ") scale(" + s + ")"}
          d="M0 -10Q1 -1 10 0Q1 1 0 10Q-1 1 -10 0Q-1 -1 0 -10"
          fill={mid}
        />
      ))}
      <circle cx="202" cy="78" r="3.5" fill={light} />
      <circle cx="64" cy="28" r="3" fill={light} />
      {kind === "web" && (
        <g transform="rotate(-8 130 90)">
          <rect x="61" y="42" width="136" height="96" rx="12" fill={side} />
          <rect x="61" y="37" width="136" height="96" rx="12" fill={face} />
          <path
            d="M61 57H197V122Q197 133 186 133H72Q61 133 61 122Z"
            fill={roof}
          />
          {[73, 81, 89].map((x) => (
            <circle key={x} cx={x} cy="47" r="2.4" fill="white" />
          ))}
          <rect x="73" y="69" width="54" height="50" rx="6" fill={light} />
          <path
            d="M73 109L91 89L105 105L116 96L127 108V113Q127 119 121 119H79Q73 119 73 113Z"
            fill={face}
          />
          <circle cx="112" cy="82" r="6" fill="white" />
          <path
            d="M138 74H182M138 85H170M138 96H179"
            stroke={light}
            strokeWidth="5"
            strokeLinecap="round"
          />
          <rect x="135" y="106" width="30" height="12" rx="5" fill={mid} />
          <path
            d="M159 91L204 121L186 124L195 144L183 150L174 130L161 143Z"
            stroke="white"
            strokeWidth="3"
            strokeLinejoin="round"
            fill={side}
          />
        </g>
      )}
      {kind === "company" && (
        <>
          <path d="M54 125l80 -34 77 32v6l-77 35 -80 -33z" fill={light} />
          <path d="M54 125l80 -34 77 32 -77 35z" fill={roof} />
          <Tower x={81} y={44} floors={7} {...{ face, side, roof }} />
          <Tower x={126} y={84} floors={4} {...{ face, side, roof }} />
          {[75, 94, 190].map((x, i) => (
            <g
              key={x}
              transform={"translate(" + x + " " + [114, 128, 110][i] + ")"}
            >
              <path d="M0 0v16" stroke={dark} strokeWidth="3" />
              <ellipse cy="-3" rx="8" ry="14" fill={face} />
            </g>
          ))}
        </>
      )}
      {kind === "report" && (
        <>
          <g transform="rotate(7 140 88)">
            <path
              d="M116 52H180Q197 52 197 69V97Q197 112 183 112V130L162 112H116Q100 112 100 95V69Q100 52 116 52"
              fill={side}
            />
          </g>
          <g transform="rotate(-6 107 85)">
            <path
              d="M82 39H144Q163 39 163 58V95Q163 113 144 113H105L77 135V113Q60 110 60 94V58Q60 39 82 39"
              fill={face}
              stroke="white"
              strokeWidth="2"
            />
            {[87, 111, 135].map((x) => (
              <circle key={x} cx={x} cy="76" r="6" fill="white" />
            ))}
          </g>
          <rect
            x="145"
            y="81"
            width="33"
            height="45"
            rx="16"
            fill="none"
            stroke="white"
            strokeWidth="9"
          />
          <rect x="134" y="105" width="55" height="44" rx="10" fill={side} />
          <rect x="134" y="101" width="55" height="44" rx="10" fill={roof} />
          <circle cx="161.5" cy="120" r="6" fill={dark} />
          <path
            d="M161.5 121v10"
            stroke={dark}
            strokeWidth="6"
            strokeLinecap="round"
          />
        </>
      )}
      {kind === "admin" && (
        <g transform="rotate(7 130 90)">
          <path
            d="M135 23L193 44V82Q193 127 135 157Q77 127 77 82V44Z"
            fill={side}
          />
          <path
            d="M129 21L187 42V80Q187 125 129 155Q71 125 71 80V42Z"
            fill={face}
            stroke="white"
            strokeWidth="2"
          />
          <path
            d="M129 34L175 51V80Q175 116 129 141Q83 116 83 80V51Z"
            fill={face}
            stroke={light}
            strokeWidth="2"
          />
          <path d="M129 35V140Q85 115 85 80V52Z" fill="white" opacity=".17" />
          <path
            d="M103 83L121 101L154 64"
            fill="none"
            stroke="white"
            strokeWidth="13"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      )}
    </svg>
  );
}

export function AccessLayout({
  kind,
  home,
  register,
  children,
}: {
  kind: Exclude<Kind, "web">;
  home: string;
  register?: boolean;
  children: ReactNode;
}) {
  const [heading, description] = register
    ? [
        "Your company workspace",
        "Set up your team, create reporting forms and share a link for each one.",
      ]
    : {
        company: [
          "Company workspace",
          "Manage your reporting forms and access the tools assigned to your role.",
        ],
        report: [
          "Reporting portal",
          "Submit a concern or return to a previous report using your company’s form.",
        ],
        admin: [
          "InTalent operations",
          "Review incoming requests and check the status of platform services.",
        ],
      }[kind];
  return (
    <div className="access">
      <header className="page-head">
        <Logo href={home} />
        <a className="quiet-link" href={previewRoot ? previewRoot + "/" : home}>
          <ArrowLeft size={16} />
          {previewRoot ? "All workspaces" : "Home"}
        </a>
      </header>
      <main className={"gate" + (register ? " signup" : "")}>
        <aside className={"illustrated " + kind}>
          <WorkspaceArt kind={kind} />
          <div>
            <h2>{heading}</h2>
            <p>{description}</p>
          </div>
        </aside>
        <div className="gate-fields">{children}</div>
      </main>
    </div>
  );
}
