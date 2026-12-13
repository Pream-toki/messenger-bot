-- Class fee payments. A person fills the /pay form, the owner confirms in /admin.
ALTER TABLE students ADD COLUMN paid_amount INTEGER DEFAULT 0;

CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  phone TEXT NOT NULL,
  course TEXT,
  amount INTEGER DEFAULT 0,
  method TEXT,
  note TEXT,
  status TEXT DEFAULT 'pending',
  psid TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  confirmed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_payments_status ON payments (status, id DESC);
