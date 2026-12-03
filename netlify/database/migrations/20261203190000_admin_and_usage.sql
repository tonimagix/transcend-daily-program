-- Admin access level, and anonymous usage counts for the admin dashboard.

-- A fourth access level above management.
ALTER TABLE users DROP CONSTRAINT users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('ship', 'management', 'executive', 'admin'));

-- The person who set the workspace up becomes the admin.
UPDATE users SET role = 'admin'
WHERE id = (SELECT id FROM users WHERE role = 'management' AND active ORDER BY id LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM users WHERE role = 'admin');

-- What guests open and tap. No name, no stateroom, no location.
-- "device" is a random number the app makes up on each phone, so the same phone is not counted twice.
CREATE TABLE events (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  sid        TEXT NOT NULL,
  at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  local_date DATE,                        -- the date and hour on the guest's own phone
  local_hour SMALLINT,
  device     TEXT NOT NULL DEFAULT '',
  form       TEXT NOT NULL DEFAULT '',    -- phone or laptop
  app        BOOLEAN NOT NULL DEFAULT FALSE,   -- opened from the home screen icon
  kind       TEXT NOT NULL,               -- open, tab, day, event, install, yhc, feedback, text
  name       TEXT NOT NULL DEFAULT '',
  ref        TEXT NOT NULL DEFAULT '',
  src        TEXT NOT NULL DEFAULT ''
);
CREATE INDEX events_by_sailing ON events (sid, kind);
