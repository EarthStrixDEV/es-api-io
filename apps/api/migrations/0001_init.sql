-- D1 holds daily usage stats only (no API keys, no request bodies).
CREATE TABLE IF NOT EXISTS daily_stats (
  day TEXT NOT NULL,          -- YYYY-MM-DD (UTC)
  endpoint TEXT NOT NULL,     -- e.g. "GET /v1/users"
  requests INTEGER NOT NULL DEFAULT 0,
  errors INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, endpoint)
);
