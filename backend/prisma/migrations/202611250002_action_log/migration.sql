CREATE INDEX "audit_logs_organization_id_created_at_id_idx" ON "mclog"."audit_logs" ("organization_id", "created_at", "id");

CREATE FUNCTION "mclog"."record_change"() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  current_row jsonb;
  previous_row jsonb;
  org_id text;
  changed jsonb;
BEGIN
  IF TG_OP = 'DELETE' THEN
    current_row := to_jsonb(OLD);
  ELSE
    current_row := to_jsonb(NEW);
  END IF;
  org_id := current_row ->> 'organization_id';

  IF org_id IS NULL THEN
    CASE TG_TABLE_NAME
      WHEN 'contacts', 'customer_addresses' THEN
        SELECT organization_id INTO org_id FROM mclog.customers WHERE id = current_row ->> 'client_id';
      WHEN 'activities' THEN
        SELECT organization_id INTO org_id FROM mclog.opportunities WHERE id = current_row ->> 'opportunity_id';
      WHEN 'proposal_versions' THEN
        SELECT organization_id INTO org_id FROM mclog.proposals WHERE id = current_row ->> 'proposal_id';
      WHEN 'proposal_items' THEN
        SELECT p.organization_id INTO org_id FROM mclog.proposal_versions v JOIN mclog.proposals p ON p.id = v.proposal_id WHERE v.id = current_row ->> 'proposal_version_id';
      WHEN 'consulting_projects' THEN
        SELECT organization_id INTO org_id FROM mclog.services WHERE id = current_row ->> 'service_id';
      WHEN 'actions' THEN
        SELECT s.organization_id INTO org_id FROM mclog.findings f JOIN mclog.consulting_projects p ON p.id = f.consulting_project_id JOIN mclog.services s ON s.id = p.service_id WHERE f.id = current_row ->> 'finding_id';
      WHEN 'findings', 'measurements', 'deliverable_tasks' THEN
        SELECT s.organization_id INTO org_id FROM mclog.consulting_projects p JOIN mclog.services s ON s.id = p.service_id WHERE p.id = current_row ->> 'consulting_project_id';
      WHEN 'shipment_lines' THEN
        SELECT organization_id INTO org_id FROM mclog.transport_orders WHERE id = current_row ->> 'transport_order_id';
      WHEN 'trip_stops', 'trip_allocations', 'trip_advances', 'expense_claims', 'fuelings', 'trip_settlements' THEN
        SELECT organization_id INTO org_id FROM mclog.trips WHERE id = current_row ->> 'trip_id';
      WHEN 'route_stops', 'route_station_relations' THEN
        SELECT organization_id INTO org_id FROM mclog.route_templates WHERE id = current_row ->> 'route_template_id';
      WHEN 'fuel_price_observations' THEN
        SELECT organization_id INTO org_id FROM mclog.fuel_stations WHERE id = current_row ->> 'fuel_station_id';
      WHEN 'financial_settlements' THEN
        SELECT organization_id INTO org_id FROM mclog.financial_titles WHERE id = current_row ->> 'financial_title_id';
      ELSE NULL;
    END CASE;
  END IF;

  -- A cascading delete can already have removed the parent; the parent's delete is logged.
  IF org_id IS NULL OR NOT EXISTS (SELECT 1 FROM mclog.organizations WHERE id = org_id) THEN
    RETURN NULL;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    previous_row := to_jsonb(OLD);
    SELECT jsonb_agg(key ORDER BY key) INTO changed
    FROM jsonb_object_keys(current_row) AS fields(key)
    WHERE key NOT IN ('updated_at','version')
      AND (current_row -> key) IS DISTINCT FROM (previous_row -> key);
    IF changed IS NULL THEN RETURN NULL; END IF;
  ELSIF TG_OP = 'INSERT' THEN
    SELECT jsonb_agg(key ORDER BY key) INTO changed FROM jsonb_each(current_row)
    WHERE value <> 'null'::jsonb AND key NOT IN ('id','organization_id','created_at','updated_at','version');
  END IF;

  INSERT INTO mclog.audit_logs (id, organization_id, action, entity_type, entity_id, payload, created_at)
  VALUES (gen_random_uuid()::text, org_id, 'DB_' || TG_OP, TG_TABLE_NAME, current_row ->> 'id',
    jsonb_build_object('fields', coalesce(changed, '[]'::jsonb))::text,
    timezone('UTC', clock_timestamp()));
  RETURN NULL;
END;
$$;

DO $$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'report_goals','customers','contacts','customer_addresses','opportunities','activities',
    'proposals','proposal_versions','proposal_items','services','consulting_projects','findings','actions',
    'measurements','deliverable_tasks','transport_orders','shipment_lines','vehicles','drivers','resource_reservations',
    'trips','trip_stops','trip_allocations','cargo_locations','cargo_items','cargo_movements','route_templates','route_stops',
    'fuel_stations','route_station_relations','fuel_price_observations','financial_accounts','financial_titles',
    'financial_settlements','money_movements','economic_entries','trip_advances','expense_claims','fuelings','trip_settlements','attachments'
  ] LOOP
    EXECUTE format('CREATE TRIGGER mclog_change_log AFTER INSERT OR UPDATE OR DELETE ON mclog.%I FOR EACH ROW EXECUTE FUNCTION mclog.record_change()', table_name);
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION "mclog"."record_change"() FROM PUBLIC;
