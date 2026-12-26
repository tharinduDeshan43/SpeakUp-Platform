ALTER TABLE "Invoice" ADD COLUMN "checkoutId" text;
CREATE UNIQUE INDEX invoice_checkout ON "Invoice" ("checkoutId") WHERE "checkoutId" IS NOT NULL;
GRANT UPDATE ("checkoutId") ON "Invoice" TO speak_runtime;
