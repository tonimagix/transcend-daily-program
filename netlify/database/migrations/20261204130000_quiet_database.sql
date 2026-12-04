-- Usage counts from guests' phones now wait outside the database and are moved in when the admin opens Insights
-- (see server/box.mjs). A batch may be moved more than once if something fails halfway.
-- Each count carries its batch and its place in that batch, so it is stored once.
ALTER TABLE events ADD COLUMN bid TEXT, ADD COLUMN seq SMALLINT;
CREATE UNIQUE INDEX events_once ON events (bid, seq) WHERE bid IS NOT NULL;
