CREATE TABLE hq_external_usage (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_key TEXT NOT NULL,
  usage_id TEXT NOT NULL,
  task_id TEXT NOT NULL,
  as_of TEXT NOT NULL,
  payload TEXT NOT NULL,
  UNIQUE(owner_key, usage_id),
  UNIQUE(owner_key, task_id, as_of)
);
