BEGIN;
SET LOCAL search_path = mclog, pg_catalog;

-- AlterTable
ALTER TABLE "opportunities" ADD COLUMN     "legacy_service_type" TEXT,
ALTER COLUMN "service_type" SET DEFAULT 'TRANSPORT';

-- AlterTable
ALTER TABLE "services" ADD COLUMN     "legacy_type" TEXT,
ALTER COLUMN "type" SET DEFAULT 'TRANSPORT';

-- CreateTable
CREATE TABLE "manual_indicators" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "description" VARCHAR(2000),
    "unit" VARCHAR(40) NOT NULL,
    "periodicity" VARCHAR(12) NOT NULL,
    "direction" VARCHAR(10) NOT NULL,
    "target" DECIMAL(16,4),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "manual_indicators_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "manual_indicator_entries" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "indicator_id" TEXT NOT NULL,
    "author_id" TEXT,
    "date" DATE NOT NULL,
    "period_start" DATE NOT NULL,
    "value" DECIMAL(16,4) NOT NULL,
    "notes" VARCHAR(2000),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "manual_indicator_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "collaborators" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "user_id" TEXT,
    "name" VARCHAR(160) NOT NULL,
    "email" VARCHAR(254),
    "phone" VARCHAR(40),
    "document" VARCHAR(40),
    "position" VARCHAR(120) NOT NULL,
    "admission_date" DATE,
    "status" VARCHAR(10) NOT NULL DEFAULT 'ATIVO',
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "collaborators_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "manual_indicators_organization_id_id_key" ON "manual_indicators"("organization_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "manual_indicator_entries_period_key" ON "manual_indicator_entries"("organization_id", "indicator_id", "period_start");

-- CreateIndex
CREATE UNIQUE INDEX "collaborators_user_id_key" ON "collaborators"("user_id");

-- CreateIndex
CREATE INDEX "collaborators_organization_id_status_name_idx" ON "collaborators"("organization_id", "status", "name");

-- CreateIndex
CREATE UNIQUE INDEX "collaborators_organization_id_document_key" ON "collaborators"("organization_id", "document");

-- AddForeignKey
ALTER TABLE "manual_indicators" ADD CONSTRAINT "manual_indicators_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manual_indicator_entries" ADD CONSTRAINT "manual_indicator_entries_organization_id_indicator_id_fkey" FOREIGN KEY ("organization_id", "indicator_id") REFERENCES "manual_indicators"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manual_indicator_entries" ADD CONSTRAINT "manual_indicator_entries_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collaborators" ADD CONSTRAINT "collaborators_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collaborators" ADD CONSTRAINT "collaborators_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Conserve a classificação original e os vínculos comerciais.
UPDATE services
SET legacy_type = type, type = 'TRANSPORT'
WHERE upper(btrim(type)) IN ('HANDLING', 'MANUSEIO', 'MIXED', 'MISTO');

UPDATE opportunities AS o
SET legacy_service_type = o.service_type,
    service_type = CASE
      WHEN upper(btrim(o.service_type)) IN ('MIXED', 'MISTO')
        AND EXISTS (
          SELECT 1 FROM services s JOIN proposals p ON p.id = s.proposal_id
          WHERE p.opportunity_id = o.id AND p.organization_id = o.organization_id
            AND s.organization_id = o.organization_id AND s.type = 'CONSULTING'
        )
        AND NOT EXISTS (
          SELECT 1 FROM services s JOIN proposals p ON p.id = s.proposal_id
          WHERE p.opportunity_id = o.id AND p.organization_id = o.organization_id
            AND s.organization_id = o.organization_id AND s.type = 'TRANSPORT'
        )
      THEN 'CONSULTING' ELSE 'TRANSPORT' END
WHERE upper(btrim(o.service_type)) IN ('HANDLING', 'MANUSEIO', 'MIXED', 'MISTO');

ALTER TABLE opportunities ADD CONSTRAINT opportunities_service_type_check CHECK (service_type IN ('TRANSPORT', 'CONSULTING'));
ALTER TABLE services ADD CONSTRAINT services_type_check CHECK (type IN ('TRANSPORT', 'CONSULTING'));
ALTER TABLE manual_indicators ADD CONSTRAINT manual_indicators_periodicity_check
  CHECK (periodicity IN ('DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY'));
ALTER TABLE manual_indicators ADD CONSTRAINT manual_indicators_direction_check CHECK (direction IN ('INCREASE', 'DECREASE'));
ALTER TABLE collaborators ADD CONSTRAINT collaborators_status_check CHECK (status IN ('ATIVO', 'INATIVO'));

DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['manual_indicators', 'manual_indicator_entries', 'collaborators'] LOOP
    EXECUTE format('ALTER TABLE mclog.%I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('REVOKE ALL ON mclog.%I FROM PUBLIC', table_name);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mclog_runtime') THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON mclog.%I TO mclog_runtime', table_name);
      EXECUTE format('CREATE POLICY mclog_runtime_access ON mclog.%I TO mclog_runtime USING (true) WITH CHECK (true)', table_name);
    END IF;
    EXECUTE format('CREATE TRIGGER mclog_change_log AFTER INSERT OR UPDATE OR DELETE ON mclog.%I FOR EACH ROW EXECUTE FUNCTION mclog.record_change()', table_name);
  END LOOP;
END $$;

COMMIT;
