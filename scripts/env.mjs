import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
const key = () => randomBytes(32).toString("hex");
const admin = key(),
  runtime = key();
writeFileSync(
  ".env",
  `ADMIN_DATABASE_URL=postgresql://installer:${admin}@127.0.0.1:55482/postgres
DATABASE_URL=postgresql://speak_runtime:${runtime}@127.0.0.1:55482/postgres
DOCKER_ADMIN_URL=postgresql://installer:${admin}@db:5432/postgres
DOCKER_RUNTIME_URL=postgresql://speak_runtime:${runtime}@db:5432/postgres
LOCAL_MASTER_KEY=${key()}
BACKUP_KEY=${key()}
AUDIT_KEY=${key()}
DEVELOPMENT_ONLY=true
MARKET_ORIGIN=http://127.0.0.1:43100
STAFF_ORIGIN=http://127.0.0.2:43101
PORTAL_ORIGIN=http://127.0.0.3:43102
PLATFORM_ORIGIN=http://127.0.0.4:43103
POSTGRES_PASSWORD=${admin}
MAIL_SINK=file
MAILPIT_PORT=1025
CLAM_SOCKET=
CLAM_HOST=
CLAM_PORT=3310
STRIPE_TEST_SECRET_KEY=
STRIPE_TEST_WEBHOOK_SECRET=
`,
  { flag: "wx", mode: 0o600 },
);
