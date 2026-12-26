import { randomBytes } from "node:crypto";
import { homedir } from "node:os";
import { writeFileSync, statSync } from "node:fs";
if (
  process.getuid?.() === 0 ||
  process.cwd() !== homedir() + "/speakup-test" ||
  statSync(".").mode & 0o077 ||
  statSync(".local").mode & 0o077
)
  throw Error("Private deployment directory required.");
const key = () => randomBytes(32).toString("hex");
const save = (path, values) =>
  writeFileSync(
    path,
    Object.entries(values)
      .map(([k, v]) => k + "=" + v + "\n")
      .join(""),
    { flag: "wx", mode: 0o600 },
  );
const database = (role) =>
  "postgresql://" +
  role +
  ":" +
  key() +
  "@localhost:56483/postgres?host=" +
  encodeURIComponent(process.cwd() + "/.local");
save(".local/admin.env", { ADMIN_DATABASE_URL: database("installer") });
save(".env", {
  DEVELOPMENT_ONLY: "true",
  PRIVATE_TEST_SOCKETS: "true",
  MAIL_SINK: "file",
  MAILPIT_PORT: "1025",
  CLAM_HOST: "",
  CLAM_SOCKET: "",
  CLAM_PORT: "3310",
  STRIPE_TEST_SECRET_KEY: "",
  STRIPE_TEST_WEBHOOK_SECRET: "",
  DATABASE_URL: database("speak_runtime"),
  AUDIT_KEY: key(),
  LOCAL_MASTER_KEY: key(),
  MARKET_ORIGIN: "http://127.0.0.1:45100",
  STAFF_ORIGIN: "http://127.0.0.2:45101",
  PORTAL_ORIGIN: "http://127.0.0.3:45102",
  PLATFORM_ORIGIN: "http://127.0.0.4:45103",
});
