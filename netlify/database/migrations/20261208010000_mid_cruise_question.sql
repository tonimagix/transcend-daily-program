-- The mid-cruise question: on the middle day of a cruise the app asks every guest once, "Are you enjoying your cruise?",
-- with five faces. The answer is kept beside the star ratings as its own kind (pulse, 1 to 5), so it has its own number
-- in the KPIs and never mixes into the star ratings. A low answer (1 or 2) is followed up like a low rating.
ALTER TABLE feedback DROP CONSTRAINT IF EXISTS feedback_kind_check;
ALTER TABLE feedback ADD CONSTRAINT feedback_kind_check CHECK (kind IN ('rating', 'recommend', 'pulse'));
