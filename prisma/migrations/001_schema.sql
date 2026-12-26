-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "Directory" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "demo" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Directory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Price" (
    "id" TEXT NOT NULL,
    "cap" INTEGER NOT NULL,
    "usd" INTEGER NOT NULL,

    CONSTRAINT "Price_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Inquiry" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "detail" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'New',
    "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Inquiry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Limit" (
    "id" TEXT NOT NULL,
    "hits" INTEGER NOT NULL DEFAULT 1,
    "until" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Limit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Workspace" (
    "tenant" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "profile" JSONB NOT NULL,
    "plan" TEXT NOT NULL,
    "billing" TEXT NOT NULL DEFAULT 'Trial',
    "trialEnds" TIMESTAMP(3) NOT NULL,
    "step" INTEGER NOT NULL DEFAULT 1,
    "draft" JSONB NOT NULL,
    "published" JSONB,
    "version" INTEGER NOT NULL DEFAULT 0,
    "tested" BOOLEAN NOT NULL DEFAULT false,
    "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Workspace_pkey" PRIMARY KEY ("tenant")
);

-- CreateTable
CREATE TABLE "Revision" (
    "tenant" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "config" JSONB NOT NULL,
    "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Revision_pkey" PRIMARY KEY ("tenant","version")
);

-- CreateTable
CREATE TABLE "Member" (
    "tenant" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "identity" BOOLEAN NOT NULL DEFAULT false,
    "verified" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "expiry" TIMESTAMP(3),
    "challenge" TEXT,
    "validUntil" TIMESTAMP(3),
    "subject" TEXT,

    CONSTRAINT "Member_pkey" PRIMARY KEY ("tenant","id")
);

-- CreateTable
CREATE TABLE "Session" (
    "tenant" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL,
    "ends" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("tenant","hash")
);

-- CreateTable
CREATE TABLE "Incident" (
    "tenant" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "digest" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "test" BOOLEAN NOT NULL DEFAULT false,
    "severity" TEXT NOT NULL DEFAULT 'Standard',
    "stage" TEXT NOT NULL DEFAULT 'Received',
    "owner" TEXT,
    "independent" BOOLEAN NOT NULL DEFAULT false,
    "hold" BOOLEAN NOT NULL DEFAULT false,
    "revision" INTEGER NOT NULL,
    "submitted" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ackDue" TIMESTAMP(3) NOT NULL,
    "feedbackDue" TIMESTAMP(3) NOT NULL,
    "acknowledged" TIMESTAMP(3),
    "resolution" TIMESTAMP(3),
    "decisionBy" TEXT,
    "outcome" TEXT,
    "optedOut" BOOLEAN NOT NULL DEFAULT false,
    "followUp" TIMESTAMP(3),

    CONSTRAINT "Incident_pkey" PRIMARY KEY ("tenant","ref")
);

-- CreateTable
CREATE TABLE "Vault" (
    "tenant" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "identity" TEXT NOT NULL,

    CONSTRAINT "Vault_pkey" PRIMARY KEY ("tenant","ref")
);

-- CreateTable
CREATE TABLE "Access" (
    "tenant" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "excluded" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Access_pkey" PRIMARY KEY ("tenant","ref","userId")
);

-- CreateTable
CREATE TABLE "Entry" (
    "tenant" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "userId" TEXT,
    "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "due" TIMESTAMP(3),
    "done" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Entry_pkey" PRIMARY KEY ("tenant","ref","id")
);

-- CreateTable
CREATE TABLE "Evidence" (
    "tenant" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "checksum" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "mime" TEXT NOT NULL,
    "storage" TEXT NOT NULL,
    "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Evidence_pkey" PRIMARY KEY ("tenant","ref","id")
);

-- CreateTable
CREATE TABLE "Event" (
    "tenant" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "actor" TEXT NOT NULL,
    "ref" TEXT,
    "action" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "created" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Event_pkey" PRIMARY KEY ("tenant","seq")
);

-- CreateTable
CREATE TABLE "Notice" (
    "tenant" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "ref" TEXT,
    "key" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sent" TIMESTAMP(3),
    "tries" INTEGER NOT NULL DEFAULT 0,
    "retry" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notice_pkey" PRIMARY KEY ("tenant","id")
);

-- CreateTable
CREATE TABLE "Campaign" (
    "tenant" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "questions" JSONB NOT NULL,
    "minimum" INTEGER NOT NULL,
    "closed" BOOLEAN NOT NULL DEFAULT false,
    "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Campaign_pkey" PRIMARY KEY ("tenant","id")
);

-- CreateTable
CREATE TABLE "Answer" (
    "tenant" TEXT NOT NULL,
    "campaign" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "scores" TEXT NOT NULL,

    CONSTRAINT "Answer_pkey" PRIMARY KEY ("tenant","campaign","id")
);

-- CreateTable
CREATE TABLE "Register" (
    "tenant" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "detail" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'Pending',
    "reviewer" TEXT,
    "reason" TEXT,
    "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Register_pkey" PRIMARY KEY ("tenant","id")
);

-- CreateTable
CREATE TABLE "Material" (
    "tenant" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "question" TEXT,
    "correct" BOOLEAN,
    "state" TEXT NOT NULL DEFAULT 'Draft',
    "version" INTEGER NOT NULL,
    "author" TEXT NOT NULL,

    CONSTRAINT "Material_pkey" PRIMARY KEY ("tenant","id")
);

-- CreateTable
CREATE TABLE "Completion" (
    "tenant" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "material" TEXT NOT NULL,
    "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Completion_pkey" PRIMARY KEY ("tenant","userId","material")
);

-- CreateIndex
CREATE UNIQUE INDEX "Directory_slug_key" ON "Directory"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "Member_tenant_email_key" ON "Member"("tenant", "email");

-- CreateIndex
CREATE INDEX "Incident_tenant_test_submitted_idx" ON "Incident"("tenant", "test", "submitted");

-- CreateIndex
CREATE INDEX "Access_tenant_userId_excluded_idx" ON "Access"("tenant", "userId", "excluded");

-- CreateIndex
CREATE INDEX "Event_tenant_ref_seq_idx" ON "Event"("tenant", "ref", "seq");

-- CreateIndex
CREATE UNIQUE INDEX "Notice_tenant_key_key" ON "Notice"("tenant", "key");

-- CreateIndex
CREATE UNIQUE INDEX "Material_tenant_title_version_key" ON "Material"("tenant", "title", "version");
