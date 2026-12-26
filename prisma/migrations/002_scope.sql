REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO speak_runtime;
GRANT SELECT, INSERT ON "Directory" TO speak_runtime;
GRANT SELECT, INSERT, UPDATE ON "Price", "Inquiry" TO speak_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON "Limit" TO speak_runtime;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO speak_runtime;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['Workspace','Revision','Member','Session','Incident','Vault','Access','Entry','Evidence','Event','Notice','Campaign','Answer','Register','Material','Completion'] LOOP
    EXECUTE format('ALTER TABLE %I ADD FOREIGN KEY (tenant) REFERENCES "Directory"(id)', t);
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY isolation ON %I TO speak_runtime USING (tenant = current_setting(''app.tenant'',true)) WITH CHECK (tenant = current_setting(''app.tenant'',true))', t);
    EXECUTE format('GRANT SELECT, INSERT ON %I TO speak_runtime',t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['Access','Vault','Entry','Evidence','Notice','Event'] LOOP
    EXECUTE format('ALTER TABLE %I ADD FOREIGN KEY (tenant,ref) REFERENCES "Incident"(tenant,ref)',t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['Access','Entry','Session','Notice','Register','Completion'] LOOP
    EXECUTE format('ALTER TABLE %I ADD FOREIGN KEY (tenant,"userId") REFERENCES "Member"(tenant,id)',t);
  END LOOP;
END $$;
GRANT UPDATE ON "Workspace","Member","Session","Incident","Access","Entry","Notice","Campaign","Register","Material" TO speak_runtime;
GRANT DELETE ON "Session" TO speak_runtime;
ALTER TABLE "Incident" ADD FOREIGN KEY (tenant,owner) REFERENCES "Member"(tenant,id);
ALTER TABLE "Incident" ADD FOREIGN KEY (tenant,"decisionBy") REFERENCES "Member"(tenant,id);
ALTER TABLE "Answer" ADD FOREIGN KEY (tenant,campaign) REFERENCES "Campaign"(tenant,id);
ALTER TABLE "Completion" ADD FOREIGN KEY (tenant,material) REFERENCES "Material"(tenant,id);
ALTER TABLE "Register" ADD FOREIGN KEY (tenant,reviewer) REFERENCES "Member"(tenant,id);
ALTER TABLE "Material" ADD FOREIGN KEY (tenant,author) REFERENCES "Member"(tenant,id);
ALTER TABLE "Workspace" ADD FOREIGN KEY (plan) REFERENCES "Price"(id);
ALTER TABLE "Campaign" ADD CHECK (minimum >= 5);
ALTER TABLE "Price" ADD CHECK (usd >= 0 AND cap > 0);
INSERT INTO "Price"(id,cap,usd) VALUES ('Starter',100,29),('Professional',250,59),('Business',1000,119),('Enterprise',2147483647,249);
