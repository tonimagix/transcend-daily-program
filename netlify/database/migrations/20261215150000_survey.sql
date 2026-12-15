-- The survey at the end of the cruise. One guest answers up to six areas, the cruise overall, would you recommend us, and
-- may add one comment. Every answer is a row of its own:
--   survey     one area (the topic), 1 to 5
--   rating     the cruise overall (topic "The whole cruise"), 1 to 5, with the comment. It counts as a star rating, the way
--              the review of the whole cruise always did, so cruises before and after this change can be compared
--   recommend  0 to 10
-- "grp" holds the answers of one guest together. It is empty for everything that is not part of a survey.
-- The name and the stateroom are stored only when the guest chose to send the survey with a name.
ALTER TABLE feedback DROP CONSTRAINT IF EXISTS feedback_kind_check;
ALTER TABLE feedback ADD CONSTRAINT feedback_kind_check CHECK (kind IN ('rating', 'recommend', 'pulse', 'survey'));
ALTER TABLE feedback ADD COLUMN grp        TEXT NOT NULL DEFAULT '';
ALTER TABLE feedback ADD COLUMN guest_name TEXT NOT NULL DEFAULT '';
ALTER TABLE feedback ADD COLUMN guest_room TEXT NOT NULL DEFAULT '';
CREATE INDEX feedback_by_guest ON feedback (grp) WHERE grp <> '';
