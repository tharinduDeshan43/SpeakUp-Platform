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
  [origins.market, "Website", "Explore the product and features"],
  [origins.staff, "Company", "Sign in or register a company"],
  [
    origins.portal,
    "Report a concern",
    "Open a company form or follow up on a report",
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
      <a className="btn" href={origins.staff + "/register"}>
        Create a workspace
      </a>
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
createRoot(document.getElementById("app")!).render(<Page />);
