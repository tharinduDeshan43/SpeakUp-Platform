import { createHmac } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createInterface } from "node:readline/promises";

function stop(message) {
  console.error(message);
  process.exit(1);
}

let [, , email, site] = process.argv;
if (!email && process.stdin.isTTY) {
  const prompt = createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  try {
    email = await prompt.question("Work email from the sign-in screen: ");
    site = await prompt.question("Company site address: ");
  } finally {
    prompt.close();
  }
}
email = email?.trim().toLowerCase();
site = site?.trim().toLowerCase();
if (!email || email === "your@email.invalid") {
  stop(
    "Use the work email you entered at sign-in. Click Request code, then Copy command on the verification screen.",
  );
}
const inbox = new URL("../.local/mail/", import.meta.url);
if (
  (!site || site === "abc-holdings") &&
  ["owner@abc-holdings.invalid", "intake@abc-holdings.invalid"].includes(
    email,
  ) &&
  existsSync(new URL("../.local/resend-test.json", import.meta.url))
)
  stop(
    "Check the verified Resend test inbox for a new code. No local copy is issued.",
  );
const missing =
  "No local code found. Check the company site address and work email, then click Request code and copy the new command.";
if (!existsSync(inbox)) stop(missing);

let file;
if (site) {
  const env = new URL("../.env", import.meta.url);
  if (existsSync(env)) process.loadEnvFile(env);
  if (!process.env.AUDIT_KEY)
    stop("Run this command in the same local installation as the app.");
  const key = createHmac("sha256", process.env.AUDIT_KEY)
    .update(site + ":" + email)
    .digest("hex");
  file = new URL(key + ".txt", inbox);
} else {
  // Keep the original single-address command for unambiguous accounts.
  const matches = readdirSync(inbox)
    .filter((name) => /^[0-9a-f]{64}\.txt$/.test(name))
    .map((name) => new URL(name, inbox))
    .filter((path) => readFileSync(path, "utf8").startsWith(email + "\n"));
  if (matches.length > 1)
    stop(
      "This email belongs to multiple workspaces. Copy the company-specific command from the verification screen.",
    );
  file = matches[0];
}
if (!file || !existsSync(file)) stop(missing);
const [address, code] = readFileSync(file, "utf8").split("\n");
if (address !== email || !/^[0-9]{8}$/.test(code)) stop(missing);
if (Date.now() - statSync(file).mtimeMs >= 600000)
  stop(
    "The local code has expired. Click Resend code or change your details and select Request code.",
  );
console.log(code);
