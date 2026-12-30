CREATE TABLE IF NOT EXISTS answers (
  id TEXT PRIMARY KEY, q TEXT NOT NULL, kind TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', title TEXT NOT NULL DEFAULT '',
  mime TEXT, seconds INTEGER, bytes INTEGER, body TEXT, transcript TEXT, transcript_error TEXT,
  device TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS answers_q ON answers (q, created_at);
