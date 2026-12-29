-- Shipsite measurement events (page_view, task_start, task_complete, export,
-- source_jump, edit, template_open, sample_load). Written by POST
-- /api/_site/events in the site's own Worker. No delete triggers: the 90-day
-- purge is a separately authorized owner operation.
CREATE TABLE IF NOT EXISTS shipsite_events (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  path TEXT NOT NULL DEFAULT '',
  props TEXT NOT NULL DEFAULT '{}',
  occurred_at TEXT NOT NULL,
  sid TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_shipsite_events_name_time ON shipsite_events (name, occurred_at);
CREATE INDEX IF NOT EXISTS idx_shipsite_events_sid ON shipsite_events (sid);
