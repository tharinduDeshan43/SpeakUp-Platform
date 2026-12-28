-- Preserve earlier captured messages. Only new, explicitly routed messages can leave the host.
ALTER TABLE "Notice" ADD COLUMN "emailRequested" boolean NOT NULL DEFAULT false;
ALTER TABLE "Member" ADD COLUMN "aliases" text NOT NULL DEFAULT '';
CREATE INDEX "pending_notice_delivery" ON "Notice" (tenant, retry) WHERE sent IS NULL AND tries < 5;
