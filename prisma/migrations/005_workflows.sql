ALTER TABLE "Member" ADD COLUMN reserve boolean NOT NULL DEFAULT false,
  ADD COLUMN "reserveSince" timestamp(3),
  ADD CONSTRAINT reserve_role CHECK (NOT reserve OR (role = 'Independent' AND NOT identity));
ALTER TABLE "Incident" ADD COLUMN quarantined boolean NOT NULL DEFAULT false,
  ADD COLUMN "recoveryBy" text, ADD COLUMN "holdReleaseBy" text,
  ADD FOREIGN KEY (tenant,"recoveryBy") REFERENCES "Member"(tenant,id),
  ADD FOREIGN KEY (tenant,"holdReleaseBy") REFERENCES "Member"(tenant,id);
CREATE INDEX "Incident_tenant_quarantined_idx" ON "Incident"(tenant,quarantined);
ALTER TABLE "Campaign" ADD COLUMN "codesRequired" boolean NOT NULL DEFAULT false;
-- Intentionally no link from an issued ballot to a member, answer or time.
CREATE TABLE "Ballot" (
  tenant text NOT NULL, campaign text NOT NULL, digest text NOT NULL,
  PRIMARY KEY(tenant,campaign,digest),
  FOREIGN KEY(tenant,campaign) REFERENCES "Campaign"(tenant,id)
);
CREATE TABLE "Invoice" (
  tenant text NOT NULL, id text NOT NULL, issuer text NOT NULL, plan text NOT NULL REFERENCES "Price"(id),
  months integer NOT NULL CHECK (months IN (1,12)), amount integer NOT NULL CHECK(amount > 0),
  currency text NOT NULL DEFAULT 'USD', state text NOT NULL DEFAULT 'Open' CHECK(state IN ('Open','Paid','Cancelled','Failed')),
  created timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, paid timestamp(3), "validUntil" timestamp(3),
  PRIMARY KEY(tenant,id), FOREIGN KEY(tenant,issuer) REFERENCES "Member"(tenant,id)
);
CREATE UNIQUE INDEX one_open_invoice ON "Invoice"(tenant) WHERE state IN ('Open','Failed');
CREATE TABLE "PaymentEvent" (
  tenant text NOT NULL, "eventId" text NOT NULL, invoice text NOT NULL, state text NOT NULL, occurred timestamp(3) NOT NULL,
  PRIMARY KEY(tenant,"eventId"), FOREIGN KEY(tenant,invoice) REFERENCES "Invoice"(tenant,id)
);
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['Ballot','Invoice','PaymentEvent'] LOOP
    EXECUTE format('ALTER TABLE %I ADD FOREIGN KEY (tenant) REFERENCES "Directory"(id)',t);
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
    EXECUTE format('CREATE POLICY isolation ON %I TO speak_runtime USING (tenant = current_setting(''app.tenant'',true)) WITH CHECK (tenant = current_setting(''app.tenant'',true))',t);
    EXECUTE format('GRANT SELECT, INSERT ON %I TO speak_runtime',t);
  END LOOP;
END $$;
GRANT DELETE ON "Ballot" TO speak_runtime;
GRANT UPDATE (state, paid, "validUntil") ON "Invoice" TO speak_runtime;
