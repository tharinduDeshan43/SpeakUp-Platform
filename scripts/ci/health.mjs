// Probe only signed-out endpoints. Keep private URLs and response data out of CI logs.
import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
const [domain, sha] = process.argv.slice(2);
if (
  !/^[a-z0-9][a-z0-9.-]*\.[a-z0-9]+$/.test(domain) ||
  !/^[a-f0-9]{40}$/.test(sha)
)
  throw Error("Invalid test target");
const origin = "https://" + domain;
const base = origin + "/speakup-test/";
async function probe(path, code, post = true, payload = {}) {
  const res = await fetch(base + path, {
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(9500),
    ...(post
      ? {
          method: "POST",
          headers: { origin, "X-Speak": "1" },
          body: new URLSearchParams({ payload: JSON.stringify(payload) }),
        }
      : {}),
  });
  if (res.status !== code) throw Error("Unexpected HTTP status");
  return post ? res.json() : res.text();
}
async function run() {
  const site = await probe("", 200, false);
  if (
    !site.includes("<title>SpeakUp | Test</title>") ||
    !site.includes("/speakup-test/preview.js") ||
    site.includes('name="access"')
  )
    throw Error();
  for (const a of ["company", "platform", "report", "website"]) {
    const status = await probe(a + "/api/health", 200);
    if (
      status.healthy !== true ||
      status.revision !== sha ||
      status.invitationsEnabled !== true ||
      status.evidenceEnabled !== true ||
      typeof status.evidenceScannerReady !== "boolean"
    )
      throw Error();
    if (a === "company")
      console.log(
        status.evidenceScannerReady
          ? "Local evidence scanner ready."
          : "Private attachment queue ready. Downloads locked pending a scan.",
      );
  }
  for (const a of ["company", "platform"]) await probe(a + "/api/me", 401);
  if ((await probe("company/api/email-mode", 200)).personal !== true)
    throw Error();
  const bundle = await probe("preview.js", 200, false);
  if (
    !bundle.includes("/platform") ||
    !bundle.includes("Reporting forms") ||
    !bundle.includes("New form") ||
    !bundle.includes("Choose evidence files") ||
    !bundle.includes("Awaiting scan") ||
    !bundle.includes("Live chat") ||
    !bundle.includes("Retry connection") ||
    !bundle.includes("Check your email") ||
    bundle.includes("Fictional data only")
  )
    throw Error();
  // Exercise the public form transport. No existing tenant, credentials or case.
  const missing = await probe("report/api/mail", 404, true, {
    slug: "qa-unregistered-" + randomUUID(),
    form: "",
    action: "upload",
    base64: Buffer.alloc(52257, 255).toString("base64"),
  });
  if (missing.error !== "Reporting website unavailable.")
    throw Error("Upload gateway check failed");
  await probe("website/api/plans", 404);
  await probe("company/api/chat", 401);
  await probe("report/api/chat", 403);
}
for (let i = 0; i < 4; i++) {
  try {
    await run();
    console.log(
      "HTTPS checks passed for the expected release, four areas, staff access, forms, attachment transport and OTP.",
    );
    break;
  } catch {
    if (i === 3) {
      console.error("HTTPS release or configuration check failed.");
      process.exitCode = 1;
      break;
    }
    await wait(2600);
  }
}
