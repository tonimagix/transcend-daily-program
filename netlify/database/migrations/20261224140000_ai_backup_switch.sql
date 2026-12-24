-- The switch for the AI backup. This step only adds one column. Nothing that exists is changed or removed.
-- backup: when true (as it always was), the AI may fall back to the key kept in the Netlify settings and to Netlify's own AI
-- while the key of the master admin is missing, refused or unreachable. When false, the AI runs on the key of the master admin only.
ALTER TABLE vault ADD COLUMN backup BOOLEAN NOT NULL DEFAULT true;
