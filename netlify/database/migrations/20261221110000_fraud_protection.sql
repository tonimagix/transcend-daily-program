-- Fraud protection. Every rating carries the ID of the phone that sent it. A rating that looks wrong becomes a case the
-- team decides on. A discarded rating is moved to feedback_held: it leaves every number, and nothing is ever deleted.
ALTER TABLE feedback ADD COLUMN device TEXT NOT NULL DEFAULT '';
CREATE INDEX feedback_by_device ON feedback (device, created_at DESC) WHERE device <> '';

-- The same columns as feedback, in the same order. A later change to feedback must be made here too.
CREATE TABLE feedback_held (LIKE feedback INCLUDING DEFAULTS);
CREATE INDEX feedback_held_by_group ON feedback_held (grp);
CREATE INDEX feedback_held_by_device ON feedback_held (device);

CREATE TABLE devices (
  id         TEXT PRIMARY KEY,                  -- the ID the app keeps on the phone
  fph        TEXT NOT NULL DEFAULT '',          -- short hash of the fingerprint below
  fp         JSONB NOT NULL DEFAULT '{}',       -- browser, screen, language, time zone. No location.
  src        TEXT NOT NULL DEFAULT '',          -- short hash of the network, never the address itself
  first_seen TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen  TIMESTAMPTZ NOT NULL DEFAULT now(),
  crew_at    TIMESTAMPTZ,                       -- a team or crew member signed in on this phone
  crew_how   TEXT NOT NULL DEFAULT '',
  banned_at  TIMESTAMPTZ,
  banned_by  TEXT NOT NULL DEFAULT ''
);
CREATE INDEX devices_by_print ON devices (fph, src);

CREATE TABLE fraud_cases (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ref        TEXT NOT NULL UNIQUE,              -- the number the rating carries (a survey: the number of the whole survey)
  sid        TEXT NOT NULL,
  device     TEXT NOT NULL,
  kind       TEXT NOT NULL,
  rating     SMALLINT,
  reasons    TEXT[] NOT NULL,
  page       TEXT NOT NULL DEFAULT '',
  src        TEXT NOT NULL DEFAULT '',
  status     TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'approved', 'discarded', 'blocked')),
  ai         TEXT NOT NULL DEFAULT '',
  decided_by TEXT NOT NULL DEFAULT '',
  decided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX fraud_cases_by_device ON fraud_cases (device);
