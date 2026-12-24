-- One master admin, and the Claude API key that powers every AI feature of the app.
-- This step only adds: one column and one table. Nothing that exists is changed or removed.

-- The master admin is exactly one person. Admins can be several. Only the master admin gives or removes admin access,
-- and only the master admin enters the Claude API key. The first admin of the app becomes the master admin.
ALTER TABLE users ADD COLUMN master BOOLEAN NOT NULL DEFAULT false;
UPDATE users SET master = true
WHERE id = (SELECT id FROM users WHERE role = 'admin' AND active ORDER BY id LIMIT 1);
-- The database itself refuses a second master admin.
CREATE UNIQUE INDEX users_one_master ON users (master) WHERE master;

-- The safe. The key is stored encrypted (AES-256-GCM). The secret that opens it is kept in the Netlify settings, never here,
-- so a copy of this database alone cannot give the key away. hint: the last four characters, to recognize the key.
CREATE TABLE vault (
  name        TEXT PRIMARY KEY,
  secret      TEXT NOT NULL,
  hint        TEXT NOT NULL DEFAULT '',
  set_by      TEXT NOT NULL DEFAULT '',
  set_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  checked_at  TIMESTAMPTZ
);
