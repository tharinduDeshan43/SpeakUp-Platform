import { randomInt, randomUUID } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { fileURLToPath, pathToFileURL } from "node:url";
import { z } from "zod";
import {
  credentialsFile,
  settings,
  testMailer,
  TestRecipientMismatch,
} from "../api/resend-test.ts";

export async function verifyInbox(ask, mail = testMailer) {
  const to = (await ask("Your verified Resend account email: ")).trim();
  if (!settings.shape.to.safeParse(to).success)
    throw Error("Use your own Resend account email.");
  if (
    (
      await ask(
        "Send ONE verification code to this inbox via Resend? Type YES: ",
      )
    ).trim() !== "YES"
  )
    return;
  const key = (
    await ask(
      "Paste your Resend sending API key (hidden) and press Enter: ",
      true,
    )
  ).trim();
  async function sendVerification(address) {
    const started = Date.now();
    const config = { to: address, key, enabledAt: started };
    if (!settings.safeParse(config).success)
      throw Error("Check the Resend sending key. Do not use a password.");
    const code = String(randomInt(10000000, 100000000));
    await mail(config).confirm(code);
    return { config, code, started };
  }
  let verification;
  try {
    verification = await sendVerification(to);
  } catch (error) {
    if (!(error instanceof TestRecipientMismatch)) throw error;
    // Only a definite recipient rejection offers one correction. Never use a
    // destination from the response or retry on a timeout.
    const corrected = (
      await ask(
        error.message +
          "\nEnter your corrected Resend account email or press Enter to cancel: ",
      )
    ).trim();
    if (!corrected) return;
    if (corrected === to || !settings.shape.to.safeParse(corrected).success)
      throw Error("Check the account email in Resend Logs. No retry sent.");
    if (
      (
        await ask(
          "Send ONE code to the corrected address using the same key? Type YES: ",
        )
      ).trim() !== "YES"
    )
      return;
    verification = await sendVerification(corrected);
  }
  const { config, code, started } = verification;
  const answer = await ask(
    "Resend accepted the message. Check Inbox and Spam.\nEnter the 8-digit setup code here (hidden): ",
    true,
  );
  if (Date.now() >= started + 600000 || answer.trim() !== code)
    throw Error("Incorrect or expired code. Run setup again.");
  const consent = await ask(
    "Inbox verified. Enable email on THIS installation for ABC Holdings?\n" +
      "Both Owner and Intake sign-in codes and new generic Intake alerts go to this one inbox.\n" +
      "Use fictional reports only. No report content is sent.\n" +
      "The API key and email will be stored as plain text in the private .local/resend-test.json file.\n" +
      "Type ENABLE to save or press Enter to stop: ",
  );
  if (consent.trim() === "ENABLE") return { ...config, enabledAt: Date.now() };
}

async function main() {
  if (!process.stdin.isTTY || !process.stdout.isTTY || process.env.CI)
    throw Error("Run setup in a private interactive terminal.");
  process.chdir(fileURLToPath(new URL("../", import.meta.url)));
  let hidden = false;
  const output = new Writable({
    write(chunk, _encoding, done) {
      if (hidden) done();
      else process.stdout.write(chunk, done);
    },
  });
  const rl = createInterface({
    input: process.stdin,
    output,
    terminal: true,
    historySize: 0,
  });
  rl.on("SIGINT", () => rl.close());
  async function ask(question, secret = false) {
    hidden = secret;
    if (hidden) process.stdout.write(question);
    try {
      return await rl.question(hidden ? "" : question);
    } finally {
      if (hidden) process.stdout.write("\n");
      hidden = false;
    }
  }
  try {
    console.log("SpeakUp | ABC Holdings | Resend Free test inbox");
    if (existsSync(credentialsFile)) {
      if (
        (
          await ask(
            "Settings exist. Type DISABLE to remove them or press Enter to keep them: ",
          )
        ).trim() === "DISABLE"
      ) {
        unlinkSync(credentialsFile);
        console.log(
          "Test email disabled here. Revoke unused keys at https://resend.com/api-keys",
        );
      }
      return;
    }
    console.log(
      "1. Sign up with your own inbox at https://resend.com/signup and verify it.",
    );
    console.log(
      "2. Use a Sending access key from that account at https://resend.com/api-keys",
    );
    console.log(
      "Do not share this key, enter passwords, or use this on a shared PC.\n",
    );
    const config = await verifyInbox(ask);
    if (!config) return console.log("No settings saved.");
    mkdirSync(".local", { recursive: true, mode: 0o700 });
    const temp = credentialsFile + "." + randomUUID();
    writeFileSync(temp, JSON.stringify(config), { mode: 0o600, flag: "wx" });
    try {
      renameSync(temp, credentialsFile);
    } catch {
      unlinkSync(temp);
      throw Error("Unable to save inbox settings.");
    }
    console.log(
      "Enabled on this installation only. Run setup again to disable.",
    );
    if (process.platform === "win32")
      console.log("Local company sign-in: http://127.0.0.2:43101/");
    console.log("Company site address: abc-holdings");
    console.log(
      "Work email: owner@abc-holdings.invalid or intake@abc-holdings.invalid",
    );
    console.log("Select Request code and check the verified inbox.");
  } finally {
    rl.close();
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main().catch((error) => {
    console.error(
      error instanceof Error &&
        !("code" in error) &&
        !(error instanceof z.ZodError)
        ? error.message
        : "Setup failed. Check the local project and permissions.",
    );
    process.exitCode = 1;
  });
}
