-- Small database for the Messenger bot.
-- Run with: npx wrangler d1 execute mm-bot-db --file=migrations/0001_init.sql --remote

CREATE TABLE IF NOT EXISTS students (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  phone TEXT,
  course TEXT,
  fee INTEGER DEFAULT 0,
  discount INTEGER DEFAULT 0,
  start_date TEXT,
  note TEXT,
  stage TEXT DEFAULT 'new',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS leads (
  psid TEXT PRIMARY KEY,
  name TEXT,
  phone TEXT,
  last_text TEXT,
  last_at TEXT DEFAULT (datetime('now')),
  count INTEGER DEFAULT 0,
  stage TEXT DEFAULT 'new'
);

CREATE TABLE IF NOT EXISTS convos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  psid TEXT NOT NULL,
  role TEXT NOT NULL,
  text TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_convos_psid ON convos (psid, id DESC);
CREATE INDEX IF NOT EXISTS idx_leads_last ON leads (last_at DESC);
