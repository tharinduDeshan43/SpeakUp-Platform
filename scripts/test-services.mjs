import { parseEnv } from "node:util";
import { homedir } from "node:os";
import { readFileSync, appendFileSync, existsSync } from "node:fs";
import { connect } from "node:net";
import { Client } from "pg";

if (!existsSync(".env"))
  throw new Error("Create the local .env with node scripts/env.mjs first.");
const env = parseEnv(readFileSync(".env", "utf8"));
const defaults = {
  MAIL_SINK: "file",
  MAILPIT_PORT: "1025",
  CLAM_HOST: "",
  CLAM_SOCKET: "",
  CLAM_PORT: "3310",
  STRIPE_TEST_SECRET_KEY: "",
  STRIPE_TEST_WEBHOOK_SECRET: "",
};
if (process.argv.includes("--add-defaults")) {
  const missing = Object.entries(defaults).filter(([name]) => !(name in env));
  if (missing.length)
    appendFileSync(
      ".env",
      "\n# Test services\n" +
        missing.map(([k, v]) => k + "=" + v + "\n").join(""),
    );
  console.log("Added missing test settings:", missing.length);
}
const e = { ...defaults, ...env };
function check(ok, msg) {
  if (!ok) {
    console.error("FAIL", msg);
    process.exitCode = 1;
  } else console.log("OK", msg);
}
function probe(options, input, expected) {
  return new Promise((resolve) => {
    const socket = connect(options);
    const finish = (ok) => {
      clearTimeout(timer);
      socket.destroy();
      resolve(ok);
    };
    const timer = setTimeout(() => finish(false), 4000);
    socket.once("error", () => finish(false));
    socket.once("close", () => finish(false));
    if (input) socket.once("connect", () => socket.write(input));
    let data = "";
    socket.on("data", (part) => {
      data += part.toString();
      if (expected.test(data)) finish(true);
      else if (data.length > 256) finish(false);
    });
  });
}
const port = (n) => Number.isInteger(+n) && +n > 0 && +n < 65536;
const vm = e.PRIVATE_TEST_SOCKETS === "true";
const sites = ["MARKET", "STAFF", "PORTAL", "PLATFORM"];
check(
  e.DEVELOPMENT_ONLY === "true" &&
    sites.every(
      (s, i) =>
        e[s + "_ORIGIN"] ===
        "http://127.0.0." + (i + 1) + ":" + (vm ? 45100 + i : 43100 + i),
    ),
  "Expected isolated test origins",
);
check(
  [e.AUDIT_KEY, e.LOCAL_MASTER_KEY].every((k) =>
    /^[a-f0-9]{64}$/.test(k || ""),
  ) && e.AUDIT_KEY !== e.LOCAL_MASTER_KEY,
  "Separate audit and encryption keys",
);
check(!e.S3_BUCKET, "Private disk storage");
check(
  !e.STRIPE_TEST_SECRET_KEY ||
    /^sk_test_[A-Za-z0-9]{16,}$/.test(e.STRIPE_TEST_SECRET_KEY),
  "Stripe Checkout " +
    (e.STRIPE_TEST_SECRET_KEY ? "key format (offline check)" : "disabled"),
);
check(
  !e.STRIPE_TEST_WEBHOOK_SECRET ||
    /^whsec_[A-Za-z0-9_]{24,}$/.test(e.STRIPE_TEST_WEBHOOK_SECRET),
  "Stripe sandbox receiver " +
    (e.STRIPE_TEST_WEBHOOK_SECRET ? "format" : "disabled"),
);
check(
  ["file", "mailpit"].includes(e.MAIL_SINK) && port(e.MAILPIT_PORT),
  "Local OTP and notice sink",
);
console.log(
  "ABC Holdings Resend test inbox settings:",
  existsSync(".local/resend-test.json")
    ? "present (delivery not tested)"
    : "off",
);
if (e.MAIL_SINK === "mailpit" && port(e.MAILPIT_PORT))
  check(
    await probe({ host: "127.0.0.1", port: +e.MAILPIT_PORT }, "", /^220[ -]/),
    "Mailpit SMTP greeting",
  );
if (e.CLAM_HOST || e.CLAM_SOCKET) {
  const socket = e.CLAM_SOCKET;
  const valid = socket
    ? !e.CLAM_HOST && socket.startsWith("/") && !socket.includes("..")
    : ["127.0.0.1", "localhost"].includes(e.CLAM_HOST) && port(e.CLAM_PORT);
  check(
    valid &&
      (await probe(
        socket ? { path: socket } : { host: e.CLAM_HOST, port: +e.CLAM_PORT },
        "zPING\0",
        /^PONG\0/,
      )),
    "Local ClamAV PING",
  );
} else
  console.log(
    "No explicit scanner configured. Check the running scanner status. Unscanned files remain locked.",
  );
let db;
try {
  const u = new URL(e.DATABASE_URL);
  if (
    u.protocol !== "postgresql:" ||
    u.username !== "speak_runtime" ||
    u.pathname !== "/postgres" ||
    (vm
      ? u.hostname !== "localhost" ||
        u.port !== "56483" ||
        u.searchParams.get("host") !== homedir() + "/speakup-test/.local"
      : u.hostname !== "127.0.0.1" || u.port !== "55482" || u.search)
  )
    throw Error();
  db = new Client({
    connectionString: e.DATABASE_URL,
    connectionTimeoutMillis: 4000,
  });
  await db.connect();
  const row = (
    await db.query(`SELECT current_user='speak_runtime' AND NOT rolsuper AND NOT rolbypassrls AS restricted,
    (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='"Incident"'::regclass) AS isolated,
    EXISTS(SELECT 1 FROM information_schema.columns WHERE table_name='Invoice' AND column_name='checkoutId') AS checkout FROM pg_roles WHERE rolname=current_user`)
  ).rows[0];
  check(
    row?.restricted && row?.isolated,
    "PostgreSQL runtime role and incident isolation",
  );
  check(row?.checkout, "Migration 007 applied");
} catch {
  check(
    false,
    "Use this project's isolated PostgreSQL test database and run migrations",
  );
} finally {
  await db?.end().catch(() => {});
}
