-- A cruise can be open for guests before it starts (early): while no other cruise is running, guests already see it.
-- The December cruise is opened this way the evening before its first day. The cruise that came with the app carries the
-- switch in its file. The draft the team is working on gets it too, so publishing that draft later does not close the
-- cruise again before it starts. The draft gets a new version number: a workspace that still holds the older draft is
-- told to load it again instead of saving over it.
UPDATE cruise_drafts SET draft = draft || '{"early":true}'::jsonb, ver = ver + 1
WHERE sid = '2026-12-05-magic' AND draft IS NOT NULL AND NOT (draft ? 'early');
