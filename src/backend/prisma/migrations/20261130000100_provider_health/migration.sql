-- SPEC-FDE 011, E1: persisted provider health, backend-only like every other table.
CREATE TABLE "ProviderHealth" (
    "provider" TEXT NOT NULL,
    "lastStatus" TEXT NOT NULL,
    "consecutiveFailures" INTEGER NOT NULL DEFAULT 0,
    "lastOkAt" TIMESTAMP(3),
    "lastFailureAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProviderHealth_pkey" PRIMARY KEY ("provider"),
    CONSTRAINT "ProviderHealth_consecutiveFailures_nonnegative" CHECK ("consecutiveFailures" >= 0)
);

ALTER TABLE "ProviderHealth" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "ProviderHealth" FROM PUBLIC;
DO $$
DECLARE
  role_name TEXT;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('REVOKE ALL ON TABLE %I.%I FROM %I', current_schema(), 'ProviderHealth', role_name);
    END IF;
  END LOOP;
END;
$$;
