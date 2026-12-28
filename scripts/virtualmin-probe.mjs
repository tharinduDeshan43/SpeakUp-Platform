import { request } from "node:http";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
const origin = (s) => process.env[s.toUpperCase() + "_ORIGIN"];
async function call(surface, path, body, host = surface, cookie = "") {
  const url = origin(host);
  return new Promise((resolve, reject) => {
    const req = request(
      {
        socketPath: ".local/" + surface + ".sock",
        path,
        method: body ? "POST" : "GET",
        agent: false,
        headers: {
          host: new URL(url).host,
          origin: url,
          "content-type": "application/json",
          "X-Speak": "1",
          cookie,
        },
      },
      (res) => {
        let text = "";
        res.setEncoding("utf8");
        res.on("data", (part) => (text += part));
        res.on("end", () =>
          resolve({
            status: res.statusCode,
            text,
            cookie: res.headers["set-cookie"]?.[0]?.split(";")[0],
          }),
        );
      },
    );
    req.on("error", reject);
    req.setTimeout(15000, () => req.destroy(new Error("No response")));
    req.end(body ? JSON.stringify(body) : undefined);
  });
}
for (const s of ["market", "staff", "portal", "platform"]) {
  const health = await call(s, "/api/health", {});
  assert.equal(health.status, 200);
  assert.equal(JSON.parse(health.text).healthy, true);
  assert.equal((await call(s, "/")).status, 200);
  console.log(s + " health and page OK");
}
assert.equal((await call("portal", "/api/health", {}, "staff")).status, 404);
assert.equal((await call("staff", "/api/me", {})).status, 401);
const slug = "unused-" + randomUUID();
assert.equal((await call("portal", "/api/site", { slug })).status, 404);
console.log("Host isolation, unknown channel and signed-out access checks OK");
assert.equal((await call("platform", "/api/me", {})).status, 401);
console.log("Signed-out operations check OK");
if (process.argv.includes("--email-login")) {
  for (const surface of ["staff", "platform"]) {
    // An unregistered address checks delivery mode without emailing a tester.
    const receipt = await call(surface, "/api/challenge", {
      slug: surface === "staff" ? slug : "platform",
      email: randomUUID() + "@unused.invalid",
    });
    assert.equal(receipt.status, 200);
    const data = JSON.parse(receipt.text);
    assert.ok(
      data.requested === true &&
        data.delivery === "resend-test" &&
        Object.keys(data).length === 2,
    );
  }
  console.log("Both sign-in routes require email.");
}
if (process.argv.includes("--otp")) {
  const response = await call("staff", "/api/email-mode", {});
  assert.equal(response.status, 200);
  const { personal } = JSON.parse(response.text);
  assert.equal(typeof personal, "boolean");
  if (process.argv.includes("--require-active")) assert.equal(personal, true);
  if (personal) {
    const receipt = await call("staff", "/api/challenge", {
      slug,
      email: randomUUID() + "@example.com",
    });
    assert.equal(receipt.status, 200);
    assert.deepEqual(JSON.parse(receipt.text), {
      requested: true,
      delivery: "email",
    });
    console.log("Member email route enabled. No delivery attempted.");
  }
}
