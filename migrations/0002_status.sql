-- Who registered, who paid, who cancelled.
-- Run with: npx wrangler d1 execute mm-bot-db --remote --file=migrations/0002_status.sql

ALTER TABLE students ADD COLUMN status TEXT DEFAULT 'new';

CREATE INDEX IF NOT EXISTS idx_students_status ON students (status);
