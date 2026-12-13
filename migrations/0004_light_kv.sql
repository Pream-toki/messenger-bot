-- KV free plan allows only 1,000 writes a day. These rows stop the bot from
-- spending them: message ids, the admin log, and the counters.
CREATE TABLE IF NOT EXISTS seen (
  mid TEXT PRIMARY KEY,
  at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  q TEXT,
  a TEXT,
  at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_events_at ON events (at DESC);
CREATE INDEX IF NOT EXISTS idx_convos_created ON convos (created_at);
