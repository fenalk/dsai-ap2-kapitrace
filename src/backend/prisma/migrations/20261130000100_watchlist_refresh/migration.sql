-- Scheduled watchlist refresh (SPEC-FDE 010, E2): last result per item and a single-run lease.
ALTER TABLE "Watchlist"
  ADD COLUMN "lastCheckedAt" TIMESTAMP(3),
  ADD COLUMN "lastStatus" TEXT,
  ADD COLUMN "lastThreatScore" DOUBLE PRECISION,
  ADD COLUMN "lastRiskLevel" TEXT,
  ADD CONSTRAINT "Watchlist_lastStatus_allowed" CHECK ("lastStatus" IN ('assessed', 'stale', 'insufficient_data', 'unavailable', 'unsupported', 'invalid')),
  ADD CONSTRAINT "Watchlist_lastThreatScore_range" CHECK ("lastThreatScore" BETWEEN 0 AND 100);

CREATE INDEX "Watchlist_lastCheckedAt_idx" ON "Watchlist"("lastCheckedAt");

CREATE TABLE "JobLease" (
    "name" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "leaseUntil" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "JobLease_pkey" PRIMARY KEY ("name")
);

-- Backend-only access, as in 20261006000200_backend_only_security.
ALTER TABLE "JobLease" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "JobLease" FROM PUBLIC;
DO $$
DECLARE
  role_name TEXT;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('REVOKE ALL ON TABLE %I.%I FROM %I', current_schema(), 'JobLease', role_name);
    END IF;
  END LOOP;
END;
$$;
