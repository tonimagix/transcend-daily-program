-- Release review, December 4: three rules the database now enforces by itself.

-- 1. Two people who press Publish in the same instant: only one publish per earlier version is accepted.
--    "base" is the version the publish was made from.
ALTER TABLE programs ADD COLUMN base BIGINT;
CREATE UNIQUE INDEX programs_one_per_base ON programs (base) WHERE base IS NOT NULL;

-- 2. A rating a phone sends twice (weak Wi-Fi, then a retry) is stored once.
--    "cid" is a random number the phone gives each rating. It says nothing about the guest.
ALTER TABLE feedback ADD COLUMN cid TEXT;
CREATE UNIQUE INDEX feedback_once ON feedback (cid) WHERE cid IS NOT NULL;

-- 3. The flood check on usage counts looks up one address in the last hour. Without this it reads the whole table every time.
CREATE INDEX events_recent_by_src ON events (src, at DESC);
