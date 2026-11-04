-- Pushes every write on live tables to /api/stream subscribers (LISTEN tracker_changes).
CREATE OR REPLACE FUNCTION notify_tracker_change() RETURNS trigger AS $$
DECLARE
  rec jsonb := to_jsonb(COALESCE(NEW, OLD));
BEGIN
  PERFORM pg_notify(
    'tracker_changes',
    json_build_object('table', TG_TABLE_NAME, 'id', COALESCE(rec->>'id', rec->>'key'), 'op', TG_OP)::text
  );
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER listings_notify AFTER INSERT OR UPDATE OR DELETE ON listings
FOR EACH ROW EXECUTE FUNCTION notify_tracker_change();
--> statement-breakpoint
CREATE TRIGGER tasks_notify AFTER INSERT OR UPDATE OR DELETE ON tasks
FOR EACH ROW EXECUTE FUNCTION notify_tracker_change();
--> statement-breakpoint
CREATE TRIGGER calls_notify AFTER INSERT OR UPDATE OR DELETE ON calls
FOR EACH ROW EXECUTE FUNCTION notify_tracker_change();
--> statement-breakpoint
CREATE TRIGGER call_entries_notify AFTER INSERT OR UPDATE OR DELETE ON call_entries
FOR EACH ROW EXECUTE FUNCTION notify_tracker_change();
--> statement-breakpoint
CREATE TRIGGER settings_notify AFTER INSERT OR UPDATE OR DELETE ON settings
FOR EACH ROW EXECUTE FUNCTION notify_tracker_change();
--> statement-breakpoint
CREATE TRIGGER statuses_notify AFTER INSERT OR UPDATE OR DELETE ON statuses
FOR EACH ROW EXECUTE FUNCTION notify_tracker_change();
