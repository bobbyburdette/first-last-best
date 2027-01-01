CREATE TABLE IF NOT EXISTS votes (
  band TEXT NOT NULL, song TEXT NOT NULL,
  voter TEXT NOT NULL,  -- random id made by the browser, not tied to a person
  pick TEXT NOT NULL,   -- show date
  day TEXT NOT NULL,
  PRIMARY KEY (band, song, voter)
);
CREATE TABLE IF NOT EXISTS limits (code TEXT PRIMARY KEY, day TEXT NOT NULL, n INTEGER NOT NULL);
