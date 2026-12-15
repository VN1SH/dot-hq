CREATE TABLE hq_reports (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_key TEXT NOT NULL,
  report_id TEXT NOT NULL,
  task_id TEXT NOT NULL,
  occurred_at TEXT NOT NULL,
  payload TEXT NOT NULL,
  UNIQUE(owner_key, report_id)
);
--> statement-breakpoint
CREATE INDEX hq_feed_by_owner ON hq_reports (owner_key, occurred_at DESC, seq DESC);
--> statement-breakpoint
CREATE INDEX hq_task_by_owner ON hq_reports (owner_key, task_id, occurred_at DESC, seq DESC);

