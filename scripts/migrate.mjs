import { Client } from "pg";
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
const client = new Client({ connectionString: process.env.ADMIN_DATABASE_URL });
const u = new URL(process.env.DATABASE_URL);
if (u.username !== "speak_runtime" || !/^[a-f0-9]{64}$/.test(u.password))
  throw Error("Generate a project-specific runtime credential");
await client.connect();
try {
  await client.query("BEGIN");
  await client.query("SELECT pg_advisory_xact_lock(6483921)");
  if (
    !(
      await client.query("SELECT 1 FROM pg_roles WHERE rolname='speak_runtime'")
    ).rowCount
  ) {
    await client.query(
      "CREATE ROLE speak_runtime LOGIN NOSUPERUSER NOINHERIT NOBYPASSRLS PASSWORD '" +
        u.password +
        "'",
    );
  }
  await client.query(
    "CREATE TABLE IF NOT EXISTS migrations(name text primary key, checksum text not null)",
  );
  for (const file of readdirSync("prisma/migrations")
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    const sql = readFileSync("prisma/migrations/" + file, "utf8").replaceAll(
      "\r\n",
      "\n",
    );
    const checksum = createHash("sha256").update(sql).digest("hex");
    const done = await client.query(
      "SELECT checksum FROM migrations WHERE name=$1",
      [file],
    );
    if (done.rowCount) {
      if (done.rows[0].checksum !== checksum)
        throw Error("Changed migration " + file);
      continue;
    }
    await client.query(sql);
    await client.query("INSERT INTO migrations VALUES($1,$2)", [
      file,
      checksum,
    ]);
    console.log("Applied", file);
  }
  await client.query("COMMIT");
} finally {
  await client.end();
}
