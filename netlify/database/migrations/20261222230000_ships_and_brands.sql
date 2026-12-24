-- Several ships in one app, and the look of the client on a cruise.

-- 1. The ships. The team adds more in the workspace. A short id never changes: it stands in the links and codes of a ship.
CREATE TABLE ships (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  ord        INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO ships (id, name, ord) VALUES ('connect', 'Transcend Connect', 1), ('evolve', 'Transcend Evolve', 2), ('create', 'Transcend Create', 3);

-- 2. What belongs to a cruise beside its program: the ship it sails on, and the brand of the client. A publish of the
--    program never touches it. A cruise without a line here sails on the first ship, in the Transcend look: that is every
--    cruise there was before this change.
CREATE TABLE cruise_meta (
  sid          TEXT PRIMARY KEY,
  ship         TEXT NOT NULL DEFAULT 'connect' REFERENCES ships (id),
  brand        JSONB,
  updated_name TEXT NOT NULL DEFAULT '',
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Which ships a person works on. An empty list means every ship, also the ones added later. The admin always has every ship.
--    The ship team that is here today works on Connect.
ALTER TABLE users ADD COLUMN ships TEXT[] NOT NULL DEFAULT '{}';
UPDATE users SET ships = '{connect}' WHERE role = 'ship';

-- 4. The activity list says on which ship something happened. Empty: it concerns no ship (a new person, say).
ALTER TABLE activity ADD COLUMN ship TEXT NOT NULL DEFAULT '';
UPDATE activity SET ship = 'connect' WHERE kind NOT LIKE 'user_%' AND kind NOT IN ('setup', 'password_reset');
