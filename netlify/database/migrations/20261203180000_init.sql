-- Transcend Connect daily program: first schema.
-- Applied by Netlify on deploy. Never edit this file after it has run: add a new migration instead.

-- People who sign in to the team workspace. Three access levels.
CREATE TABLE users (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email       TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL DEFAULT '',
  role        TEXT NOT NULL CHECK (role IN ('ship', 'management', 'executive')),
  pass        TEXT NOT NULL,                       -- scrypt hash, never the password itself
  must_change BOOLEAN NOT NULL DEFAULT TRUE,       -- true while the person still uses the code they were given
  active      BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_login  TIMESTAMPTZ
);

-- One row per signed-in browser. The cookie holds a random token; only its hash is stored here.
CREATE TABLE sessions (
  token      TEXT PRIMARY KEY,
  user_id    BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL
);

-- Used to slow down password guessing.
CREATE TABLE login_attempts (
  id    BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email TEXT NOT NULL,
  src   TEXT NOT NULL,
  ok    BOOLEAN NOT NULL,
  at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX login_attempts_recent ON login_attempts (email, at DESC);

-- Every publish adds a row. The newest row is what guests see. Older rows are the history.
CREATE TABLE programs (
  ver            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  sid            TEXT NOT NULL,                    -- which sailing this program belongs to
  program        JSONB NOT NULL,
  published_by   BIGINT REFERENCES users (id) ON DELETE SET NULL,
  published_name TEXT NOT NULL DEFAULT '',
  published_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  summary        TEXT NOT NULL DEFAULT ''
);

-- The one shared draft the team works on before publishing.
CREATE TABLE drafts (
  id           SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  draft        JSONB,
  ver          BIGINT NOT NULL DEFAULT 0,
  updated_name TEXT NOT NULL DEFAULT '',
  updated_at   TIMESTAMPTZ
);
INSERT INTO drafts (id) VALUES (1);

-- Guest ratings. No guest name, no stateroom.
CREATE TABLE feedback (
  id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  sid          TEXT NOT NULL,
  kind         TEXT NOT NULL DEFAULT 'rating' CHECK (kind IN ('rating', 'recommend')),
  rating       SMALLINT NOT NULL CHECK (rating BETWEEN 0 AND 10),   -- rating: 1 to 5 stars. recommend: 0 to 10
  topic        TEXT NOT NULL DEFAULT '',
  comment      TEXT NOT NULL DEFAULT '',
  day          SMALLINT,
  port         TEXT NOT NULL DEFAULT '',
  src          TEXT NOT NULL DEFAULT '',                             -- short hash, only to stop flooding
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  handled_at   TIMESTAMPTZ,                                          -- follow up on low ratings
  handled_name TEXT NOT NULL DEFAULT '',
  handled_note TEXT NOT NULL DEFAULT ''
);
CREATE INDEX feedback_by_sailing ON feedback (sid, created_at DESC);

-- Who did what and when: publishes, team changes, follow ups.
CREATE TABLE activity (
  id     BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  actor  TEXT NOT NULL DEFAULT '',
  kind   TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT ''
);
