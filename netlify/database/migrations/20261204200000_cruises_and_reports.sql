-- Cruises by date, and the register of official reports.

-- 1. Several cruises now live side by side, each with its own chain of versions.
--    "One publish per earlier version" is therefore counted per cruise.
DROP INDEX programs_one_per_base;
CREATE UNIQUE INDEX programs_one_per_cruise_base ON programs (sid, base) WHERE base IS NOT NULL;
CREATE INDEX programs_by_cruise ON programs (sid, ver DESC);

-- 2. One draft per cruise, so the next cruise can be prepared while the running one is still being changed.
CREATE TABLE cruise_drafts (
  sid          TEXT PRIMARY KEY,
  draft        JSONB,
  ver          BIGINT NOT NULL DEFAULT 0,
  updated_name TEXT NOT NULL DEFAULT '',
  updated_at   TIMESTAMPTZ
);
-- The draft the team was working on moves over to its cruise. Until now there was one cruise, the one that came with
-- the app, so a draft that does not name its cruise belongs to that one. The old table stays as it is.
INSERT INTO cruise_drafts (sid, draft, ver, updated_name, updated_at)
SELECT COALESCE(NULLIF(draft->>'sid', ''), '2026-12-05-magic'), draft, GREATEST(ver, 1), updated_name, updated_at FROM drafts
WHERE id = 1 AND draft IS NOT NULL;

-- 3. A cruise taken off the list. Its ratings and counts stay in the database.
CREATE TABLE cruises_removed (
  sid          TEXT PRIMARY KEY,
  removed_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  removed_name TEXT NOT NULL DEFAULT ''
);

-- 4. The register of official reports. Every report that is issued gets a number and two fingerprints (SHA-256):
--    one of the data it was made from and one of the file itself. The file is kept on the shelf (server/box.mjs).
CREATE TABLE reports (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  number      TEXT NOT NULL UNIQUE,                -- TC-2026-0001
  sid         TEXT NOT NULL,
  kind        TEXT NOT NULL CHECK (kind IN ('feedback', 'insights')),
  cruise      TEXT NOT NULL DEFAULT '',            -- the name of the cruise when the report was issued
  issued_name TEXT NOT NULL DEFAULT '',
  issued_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  data_hash   TEXT NOT NULL DEFAULT '',
  file_hash   TEXT NOT NULL DEFAULT '',
  bytes       INT NOT NULL DEFAULT 0,
  summary     JSONB NOT NULL DEFAULT '{}'
);
CREATE INDEX reports_by_cruise ON reports (sid, id DESC);
CREATE INDEX reports_by_file ON reports (file_hash);
