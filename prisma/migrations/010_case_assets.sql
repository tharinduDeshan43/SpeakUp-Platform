-- Earlier releases inserted records only after a successful scan. Leave those
-- objects at their original keys. Unknown provenance stays out of the mailbox.
ALTER TABLE "Evidence"
  ADD COLUMN "source" text NOT NULL DEFAULT 'legacy'
    CHECK ("source" IN ('legacy','staff','reporter')),
  ADD COLUMN "scanState" text NOT NULL DEFAULT 'clean'
    CHECK ("scanState" IN ('pending','clean','blocked')),
  ADD COLUMN "checkedAt" timestamp(3),
  ADD CONSTRAINT "evidence_version" CHECK (
    ("storage" IN ('local','s3') AND "source"='legacy' AND "scanState"='clean') OR
    ("storage" IN ('local-v2','s3-v2') AND "source" <> 'legacy' AND
      ("scanState"='pending' OR "checkedAt" IS NOT NULL))
  );
GRANT UPDATE ("scanState","checkedAt") ON "Evidence" TO speak_runtime;
CREATE INDEX "pending_files" ON "Evidence" ("tenant", "checkedAt" NULLS FIRST, "created") WHERE "scanState"='pending';
