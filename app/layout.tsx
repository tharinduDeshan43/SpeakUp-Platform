import "@fontsource-variable/nunito/index.css";
import "./style.css";
import "./system.css";
import "./survey.css";
import "./workspace.css";
import "./ceo.css";
import "./chat.css";
export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
