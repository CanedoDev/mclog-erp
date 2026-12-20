BEGIN;

ALTER TABLE "mclog"."report_goals"
  ADD COLUMN "current_value" DECIMAL(14,2),
  ADD COLUMN "status_override" VARCHAR(20),
  ADD COLUMN "created_by_id" TEXT,
  ADD COLUMN "updated_by_id" TEXT,
  ADD CONSTRAINT "report_goals_status_override_check"
    CHECK ("status_override" IN ('SCHEDULED', 'NO_DATA', 'IN_PROGRESS', 'ACHIEVED', 'EXPIRED')),
  ADD CONSTRAINT "report_goals_created_by_id_fkey"
    FOREIGN KEY ("created_by_id") REFERENCES "mclog"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "report_goals_updated_by_id_fkey"
    FOREIGN KEY ("updated_by_id") REFERENCES "mclog"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "mclog"."attachments"
  ADD COLUMN "uploaded_by_id" TEXT,
  ADD COLUMN "inspected_at" TIMESTAMP(3),
  ADD CONSTRAINT "attachments_uploaded_by_id_fkey"
    FOREIGN KEY ("uploaded_by_id") REFERENCES "mclog"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

COMMIT;
