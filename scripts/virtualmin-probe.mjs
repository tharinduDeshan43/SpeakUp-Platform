import { request } from "node:http";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHmac } from "node:crypto";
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
  assert.equal(
    (await call(s, s === "portal" ? "/abc-holdings" : "/")).status,
    200,
  );
  console.log(s + " health and page OK");
}
assert.equal((await call("portal", "/api/health", {}, "staff")).status, 404);
assert.equal((await call("staff", "/api/me", {})).status, 401);
const slug = "abc-holdings";
assert.equal((await call("portal", "/api/site", { slug })).status, 200);
console.log(
  "Host isolation, anonymous channel and signed-out access checks OK",
);
if (process.argv.includes("--signin")) {
  const email = "owner@abc-holdings.invalid";
  const result = await call("staff", "/api/challenge", { slug, email });
  assert.equal(result.status, 200);
  const file = createHmac("sha256", process.env.AUDIT_KEY)
    .update(slug + ":" + email)
    .digest("hex");
  const code = (await readFile(".local/mail/" + file + ".txt", "utf8")).split(
    "\n",
  )[1];
  const login = await call("staff", "/api/login", { slug, email, code });
  assert.equal(login.status, 200);
  const me = await call("staff", "/api/me", {}, "staff", login.cookie);
  assert.equal(me.status, 200);
  assert.equal(JSON.parse(me.text).role, "Owner");
  assert.equal(JSON.parse(me.text).cases, undefined);
  assert.equal(
    (await call("staff", "/api/logout", {}, "staff", login.cookie)).status,
    200,
  );
  console.log("Synthetic sign-in, role separation and logout OK");
}
