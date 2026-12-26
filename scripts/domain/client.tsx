import { createRoot } from "react-dom/client";
import { Staff } from "../../app/staff";
import { Market } from "../../app/market";
import { Portal } from "../../app/portal";
import { Logo, previewRoot } from "../../app/ui";
import { pages } from "../../app/copy";

const base = window.location.origin + previewRoot;
const origins = {
  market: base + "/website",
  staff: base + "/company",
  portal: base + "/report",
  platform: base + "/intalent",
};
const [section, ...path] = location.pathname
  .slice(previewRoot.length)
  .split("/")
  .filter(Boolean);
const links = [
  [origins.market, "Website", "Explore the product and plans"],
  [origins.staff, "Company", "Sign in or register a test company"],
  [
    origins.portal + "/abc-holdings",
    "Report a concern",
    "Try anonymous reporting for ABC Holdings",
  ],
  [origins.platform, "InTalent", "Open platform operations"],
];
function Home() {
  return (
    <main className="wide testhome">
      <Logo href={base + "/"} />
      <h1>Choose a workspace</h1>
      <div className="testlinks">
        {links.map(([href, title, hint]) => (
          <a className="card" key={href} href={href}>
            <h2>{title} ↗</h2>
            <p>{hint}</p>
          </a>
        ))}
      </div>
      <h2>Test accounts</h2>
      <p>
        Use company site <b>abc-holdings</b> and select <b>Request code</b>.
        Your eight-digit code appears on the sign-in page.
      </p>
      <dl>
        {[
          ["Company owner", "owner@abc-holdings.invalid"],
          ["Intake officer", "intake@abc-holdings.invalid"],
          ["Independent recipient", "independent@abc-holdings.invalid"],
          ["InTalent operations", "platform@platform.invalid"],
        ].map(([role, email]) => (
          <div key={role}>
            <dt>{role}</dt>
            <dd>{email}</dd>
          </div>
        ))}
      </dl>
    </main>
  );
}
function Page() {
  if (!section) return <Home />;
  if (
    section === "website" &&
    (!path.length || Object.hasOwn(pages, path.join("/")))
  )
    return <Market path={path.join("/")} origins={origins} />;
  if (section === "report") return <Portal path={path} />;
  if (
    (section === "company" &&
      (!path.length || path.join("/") === "register")) ||
    (section === "intalent" && !path.length)
  )
    return (
      <Staff path={path} platform={section === "intalent"} origins={origins} />
    );
  return (
    <main className="auth card">
      <h1>Page unavailable</h1>
      <a href={base + "/"}>Choose a workspace</a>
    </main>
  );
}
createRoot(document.getElementById("app")!).render(
  <>
    <div className="testbar" dir="ltr">
      <a href={base + "/"}>SpeakUp test</a>
      <span>Fictional data only</span>
      <form method="post" action={base + "/lock"}>
        <button name="action" value="lock">
          Lock preview
        </button>
      </form>
    </div>
    <Page />
  </>,
);
