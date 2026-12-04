-- A cruise now shows to guests only between its start and its end. The standard is the swap at noon: a cruise starts at
-- 12:00 PM on its first day and ends at 12:00 PM on its last day. The cruise that came with the app carries these times
-- in its file. The draft the team is working on gets the same times, so publishing it later does not take them away again.
UPDATE cruise_drafts SET draft = draft || '{"from":"12:00","until":"12:00"}'::jsonb
WHERE sid = '2026-12-05-magic' AND draft IS NOT NULL AND NOT (draft ? 'from') AND NOT (draft ? 'until');
