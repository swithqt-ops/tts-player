CREATE TABLE episodes (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  voice TEXT NOT NULL,
  duration REAL NOT NULL,
  preview TEXT NOT NULL,
  sentences TEXT NOT NULL,
  position REAL NOT NULL DEFAULT 0,
  position_at INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE usage (
  month TEXT PRIMARY KEY,
  chars INTEGER NOT NULL
);
