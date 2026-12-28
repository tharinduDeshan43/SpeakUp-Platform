import { ArrowRight, CircleHelp } from "lucide-react";
import { WorkspaceArt } from "../../app/art";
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
  platform: base + "/platform",
};
const [section, ...path] = location.pathname
  .slice(previewRoot.length)
  .split("/")
  .filter(Boolean);
const links = [
  [
    origins.staff,
    "Company",
    "Sign in with your work email to open your assigned tools.",
    "Company sign in",
    "company",
  ],
  [
    origins.portal,
    "Report a concern",
    "Submit a report or follow up with your reference and key. No account needed.",
    "Open reporting portal",
    "report",
  ],
  [
    origins.market,
    "Website",
    "Explore SpeakUp features and learn how it works.",
    "Explore website",
    "web",
  ],
  [
    origins.platform,
    "Platform",
    "Access platform operations and support requests.",
    "Operator sign in",
    "admin",
  ],
] as const;
function Home() {
  return (
    <div className="launch">
      <header className="page-head">
        <Logo href={base + "/"} />
        <nav className="row">
          <a className="quiet-link" href={origins.market + "/help"}>
            <CircleHelp size={17} />
            Help
          </a>
          <a className="btn" href={origins.staff + "/register"}>
            Create a workspace <ArrowRight size={17} />
          </a>
        </nav>
      </header>
      <main>
        <h1>Choose a workspace</h1>
        <p>
          Choose what you want to do. Survey participants should use their
          invitation link.
        </p>
        <div className="launch-grid">
          {links.map(([href, title, hint, action, kind]) => (
            <a key={kind} href={href} className={kind}>
              <div className="illustrated">
                <WorkspaceArt kind={kind} />
              </div>
              <div className="destination">
                <h2>{title}</h2>
                <p>{hint}</p>
                <span>
                  {action}
                  <ArrowRight size={17} />
                </span>
              </div>
            </a>
          ))}
        </div>
      </main>
      <footer>
        <span>SpeakUp</span>
        <a href={origins.market + "/privacy"}>Privacy</a>
        <a href={origins.market + "/help"}>Support</a>
      </footer>
    </div>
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
    (section === "platform" && !path.length)
  )
    return (
      <Staff path={path} platform={section === "platform"} origins={origins} />
    );
  return (
    <main className="auth card">
      <h1>Page unavailable</h1>
      <a href={base + "/"}>Choose a workspace</a>
    </main>
  );
}
createRoot(document.getElementById("app")!).render(<Page />);
