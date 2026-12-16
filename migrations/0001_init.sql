CREATE TABLE daily (
  component TEXT NOT NULL,
  day       TEXT NOT NULL,
  total     INTEGER NOT NULL DEFAULT 0,
  down      INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (component, day)
);

CREATE TABLE current (
  component  TEXT PRIMARY KEY,
  failures   INTEGER NOT NULL DEFAULT 0,
  checked_at TEXT NOT NULL
);

-- Last good copy of the incidents, so they still show while the API is down.
CREATE TABLE incidents_cache (
  id   INTEGER PRIMARY KEY CHECK (id = 1),
  body TEXT NOT NULL
);
