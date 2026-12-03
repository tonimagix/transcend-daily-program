-- Transcend Connect Daily Program: database plan for Netlify Database (Postgres).
-- DRAFT. Not applied yet and not tested.
-- Logins and access levels live in Netlify Identity (roles: ship, management, executive).
-- The server functions check the level before every read or write, so the browser never talks to the database directly.

-- One row per sailing. "program" is what guests see. "draft" is the team's work in progress.
create table sailings (
  id uuid primary key default gen_random_uuid(),
  ship text not null default 'Transcend Connect',
  title text not null default '',
  start_date date,
  guests integer,
  is_current boolean not null default false,
  program jsonb not null default '{"days": []}'::jsonb,
  draft jsonb,
  published_at timestamptz,
  published_by text,
  draft_updated_at timestamptz,
  draft_updated_by text
);

-- Guest ratings. No guest name, no stateroom.
create table feedback (
  id bigint generated always as identity primary key,
  sailing_id uuid not null references sailings (id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  topic text not null check (char_length(topic) <= 60),
  comment text not null default '' check (char_length(comment) <= 2000),
  day smallint,
  port text,
  created_at timestamptz not null default now()
);
create index feedback_by_sailing on feedback (sailing_id, created_at desc);

-- Who may do what (enforced in the server functions):
--   guests, no login   read the published program, send feedback
--   ship team          read and write the draft, publish, read feedback
--   management         everything the ship team can, plus cruise settings and team logins
--   executive          read feedback and KPIs only
