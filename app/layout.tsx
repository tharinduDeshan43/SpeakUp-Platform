import "@fontsource/poppins/latin-400.css";
import "@fontsource/poppins/latin-500.css";
import "@fontsource/poppins/latin-600.css";
import "@fontsource/poppins/latin-700.css";
import "./style.css";
import { headers } from "next/headers";
export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  const site = (await headers()).get("x-surface");
  return (
    <html lang="en">
      <body>
        {site !== "market" && (
          <div className="sandbox">
            Local evaluation · Use fictional information only
          </div>
        )}
        {children}
      </body>
    </html>
  );
}
