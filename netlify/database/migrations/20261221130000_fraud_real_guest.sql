-- The ship team can say that a flagged rating came from a real guest. It is a note for the office and changes no number.
ALTER TABLE fraud_cases ADD COLUMN real_by TEXT NOT NULL DEFAULT '';
ALTER TABLE fraud_cases ADD COLUMN real_at TIMESTAMPTZ;
