-- Removing an old assignment cannot erase a recorded conflict.
CREATE POLICY preserve_exclusions ON "Access" AS RESTRICTIVE FOR DELETE TO speak_runtime USING (NOT excluded);
GRANT DELETE ON "Access" TO speak_runtime;
CREATE FUNCTION enforce_exclusion() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.excluded AND NEW IS DISTINCT FROM OLD THEN
   RAISE EXCEPTION 'Cannot alter an exclusion';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER immutable_exclusions BEFORE UPDATE ON "Access" FOR EACH ROW EXECUTE FUNCTION enforce_exclusion();
