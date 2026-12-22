-- After the cruise: a survey link for the guests of a cruise, and one for the client who chartered the ship.

-- 1. The links. A cruise has at most one of each kind. until: the last minute it is open, as ship time (2027-01-15T23:59).
--    questions: only for the client, up to four, written by the office. A new token makes the old link stop.
CREATE TABLE survey_links (
  sid          TEXT NOT NULL,
  kind         TEXT NOT NULL CHECK (kind IN ('guest', 'client')),
  token        TEXT NOT NULL UNIQUE,
  until        TEXT NOT NULL,
  questions    JSONB,
  created_name TEXT NOT NULL DEFAULT '',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (sid, kind)
);

-- 2. What a client answered. Every answer keeps the question it belongs to, so a question changed later does not change old answers.
--    Guest answers need no table of their own: they are the same survey as in the app and go where its answers go.
CREATE TABLE client_answers (
  id         BIGSERIAL PRIMARY KEY,
  sid        TEXT NOT NULL,
  cid        TEXT NOT NULL UNIQUE,
  answers    JSONB NOT NULL,
  name       TEXT NOT NULL DEFAULT '',
  src        TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX client_answers_sid ON client_answers (sid);
