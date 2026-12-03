-- Transcend Connect Daily Program: database plan for Supabase.
-- DRAFT. Not applied to any project yet and not tested. It shows the three access levels and who can do what.

create type public.access_level as enum ('ship', 'management', 'executive');

-- One row per team member. The level decides what the person sees after signing in.
create table public.team (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  level public.access_level not null default 'ship',
  created_at timestamptz not null default now()
);

create or replace function public.my_level() returns public.access_level
language sql stable security definer set search_path = '' as $$
  select level from public.team where id = (select auth.uid())
$$;

-- One row per sailing. "program" is what guests see.
create table public.sailings (
  id uuid primary key default gen_random_uuid(),
  ship text not null default 'Transcend Connect',
  title text not null default '',
  start_date date,
  guests integer,
  is_current boolean not null default false,
  program jsonb not null default '{"days": []}'::jsonb,
  published_at timestamptz,
  published_by uuid references auth.users (id)
);

-- Work in progress. Guests never read this table.
create table public.drafts (
  sailing_id uuid primary key references public.sailings (id) on delete cascade,
  program jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id)
);

-- Guest ratings. No guest name, no stateroom.
create table public.feedback (
  id bigint generated always as identity primary key,
  sailing_id uuid not null references public.sailings (id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  topic text not null check (char_length(topic) <= 60),
  comment text not null default '' check (char_length(comment) <= 2000),
  day smallint,
  port text,
  created_at timestamptz not null default now()
);

alter table public.team enable row level security;
alter table public.sailings enable row level security;
alter table public.drafts enable row level security;
alter table public.feedback enable row level security;

-- Team: everyone reads their own row. Management reads and manages everyone.
create policy "read own row or all for management" on public.team for select to authenticated
  using (id = (select auth.uid()) or public.my_level() = 'management');
create policy "management manages team" on public.team for all to authenticated
  using (public.my_level() = 'management') with check (public.my_level() = 'management');

-- Published program: anyone reads it, guests included. Ship team and management change it.
create policy "anyone reads the published program" on public.sailings for select to anon, authenticated using (true);
create policy "ship team and management publish" on public.sailings for all to authenticated
  using (public.my_level() in ('ship', 'management')) with check (public.my_level() in ('ship', 'management'));

-- Drafts: ship team and management only.
create policy "ship team and management edit drafts" on public.drafts for all to authenticated
  using (public.my_level() in ('ship', 'management')) with check (public.my_level() in ('ship', 'management'));

-- Feedback: guests send it without signing in. Every team level reads it. Executives never write anything.
create policy "guests send feedback" on public.feedback for insert to anon, authenticated with check (true);
create policy "team reads feedback" on public.feedback for select to authenticated using (public.my_level() is not null);
create policy "management removes feedback" on public.feedback for delete to authenticated using (public.my_level() = 'management');
