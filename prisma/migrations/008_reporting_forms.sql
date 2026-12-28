-- Each company's existing workspace remains its main form (empty form key).
INSERT INTO "Price"(id,cap,usd) VALUES ('Free',2147483647,0) ON CONFLICT (id) DO NOTHING;
ALTER TABLE "Workspace" ALTER COLUMN "trialEnds" DROP NOT NULL;
CREATE TABLE "ReportingForm" (
  tenant text NOT NULL REFERENCES "Directory"(id),
  slug text NOT NULL CHECK (slug ~ '^[a-z0-9][a-z0-9-]{1,57}[a-z0-9]$'),
  name text NOT NULL,
  draft jsonb NOT NULL,
  published jsonb,
  version integer NOT NULL DEFAULT 0,
  step integer NOT NULL DEFAULT 1,
  tested boolean NOT NULL DEFAULT false,
  created timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (tenant,slug)
);
ALTER TABLE "ReportingForm" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ReportingForm" FORCE ROW LEVEL SECURITY;
CREATE POLICY isolation ON "ReportingForm" TO speak_runtime
 USING (tenant = current_setting('app.tenant',true))
 WITH CHECK (tenant = current_setting('app.tenant',true));
GRANT SELECT, INSERT, UPDATE ON "ReportingForm" TO speak_runtime;
ALTER TABLE "Revision" ADD COLUMN form text NOT NULL DEFAULT '';
ALTER TABLE "Revision" DROP CONSTRAINT "Revision_pkey", ADD PRIMARY KEY(tenant, form, version);
ALTER TABLE "Incident" ADD COLUMN form text NOT NULL DEFAULT '';
