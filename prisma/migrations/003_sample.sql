-- Isolated fictional history for the public product illustration. No foreign key to customers.
CREATE TABLE "Illustration" (id integer PRIMARY KEY, day integer NOT NULL, category text NOT NULL, stage text NOT NULL);
GRANT SELECT ON "Illustration" TO speak_runtime;
INSERT INTO "Illustration"
SELECT n, (n*37 + n*n/31)%84,
 (ARRAY['Workplace conduct','Fraud','Harassment','Other'])[1+CASE WHEN n%10<4 THEN 0 WHEN n%10<7 THEN 1 WHEN n%10<9 THEN 2 ELSE 3 END],
 (ARRAY['Received','Under investigation','Resolved','Closed'])[1+CASE WHEN n%12<2 THEN 0 WHEN n%12<5 THEN 1 WHEN n%12<7 THEN 2 ELSE 3 END]
FROM generate_series(1,124) n;
