-- Game details any team parent can fill in (jersey colour, locker room, rink or field), kid snack
-- and tailgate sign-ups, and links to the team's photo albums, videos and fundraisers (links only:
-- no photos or videos are stored, and no money passes through Sideline). All visible only to Sideline parents with that team connected.
-- Run once after 0007: SQL Editor → New query → paste → Run.

-- ---------------------------------------------------------------------------------------------
-- Game details: one row per event, editable by any parent on the team (last change wins).
create table if not exists public.event_details (
  team_key text not null check (char_length(team_key) between 1 and 300),
  event_key text not null check (char_length(event_key) between 1 and 200),
  jersey text check (char_length(jersey) <= 40),
  locker_room text check (char_length(locker_room) <= 40),
  rink text check (char_length(rink) <= 60),
  updated_by uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  updated_at timestamptz not null default now(),
  primary key (team_key, event_key)
);
alter table public.event_details enable row level security;
grant select, insert (team_key, event_key, jersey, locker_room, rink, updated_by, updated_at),
  update (team_key, event_key, jersey, locker_room, rink, updated_by, updated_at) on public.event_details to authenticated;
drop policy if exists "Team parents see game details" on public.event_details;
create policy "Team parents see game details" on public.event_details for select to authenticated using (public.on_team(team_key));
drop policy if exists "Team parents add game details" on public.event_details;
create policy "Team parents add game details" on public.event_details for insert to authenticated
  with check (public.on_team(team_key) and updated_by = (select auth.uid()));
drop policy if exists "Team parents change game details" on public.event_details;
create policy "Team parents change game details" on public.event_details for update to authenticated
  using (public.on_team(team_key)) with check (public.on_team(team_key) and updated_by = (select auth.uid()));

-- ---------------------------------------------------------------------------------------------
-- Sign-ups: who's bringing what. list 'snack' is the kids' after-game snack, 'tailgate' the
-- parents' tailgate. A row is an item someone claimed, or one added as needed (claimed_by null).
create table if not exists public.event_signups (
  id uuid primary key default gen_random_uuid(),
  team_key text not null check (char_length(team_key) between 1 and 300),
  event_key text not null check (char_length(event_key) between 1 and 200),
  event_start timestamptz,
  list text not null check (list in ('snack', 'tailgate')),
  item text not null check (char_length(item) between 1 and 60),
  note text check (char_length(note) <= 120),
  added_by uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  claimed_by uuid references public.profiles (id) on delete set null,
  claimed_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists event_signups_item on public.event_signups (team_key, event_key, list, lower(item));
alter table public.event_signups enable row level security;
grant select, delete, insert (team_key, event_key, event_start, list, item, note, claimed_by, claimed_at),
  update (note, claimed_by, claimed_at) on public.event_signups to authenticated;
drop policy if exists "Team parents see sign-ups" on public.event_signups;
create policy "Team parents see sign-ups" on public.event_signups for select to authenticated
  using (public.on_team(team_key) and not public.blocked_between(added_by)
    and (claimed_by is null or not public.blocked_between(claimed_by)));
drop policy if exists "Team parents add sign-ups" on public.event_signups;
create policy "Team parents add sign-ups" on public.event_signups for insert to authenticated
  with check (public.on_team(team_key) and added_by = (select auth.uid())
    and (claimed_by is null or claimed_by = (select auth.uid())));
-- Claim an open item, or change/let go of your own claim.
drop policy if exists "Team parents claim items" on public.event_signups;
create policy "Team parents claim items" on public.event_signups for update to authenticated
  using (public.on_team(team_key) and (claimed_by is null or claimed_by = (select auth.uid())))
  with check (claimed_by is null or claimed_by = (select auth.uid()));
drop policy if exists "Adders remove open items" on public.event_signups;
create policy "Adders remove open items" on public.event_signups for delete to authenticated
  using (added_by = (select auth.uid()) and (claimed_by is null or claimed_by = (select auth.uid())));

-- ---------------------------------------------------------------------------------------------
-- Links to the team's photo albums, videos (Google Photos, Shutterfly, YouTube, …) and fundraisers or
-- donation pages (GoFundMe, a team store, …). Any giving happens on that site, never in Sideline.
create table if not exists public.team_media_links (
  id uuid primary key default gen_random_uuid(),
  team_key text not null check (char_length(team_key) between 1 and 300),
  kind text not null check (kind in ('photos', 'videos', 'donations')),
  title text not null check (char_length(title) between 1 and 80),
  url text not null check (char_length(url) between 10 and 500 and url ~* '^https://'),
  posted_by uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists team_media_links_team on public.team_media_links (team_key, kind);
alter table public.team_media_links enable row level security;
grant select, delete, insert (team_key, kind, title, url), update (title, url) on public.team_media_links to authenticated;
drop policy if exists "Team parents see media links" on public.team_media_links;
create policy "Team parents see media links" on public.team_media_links for select to authenticated
  using (posted_by = (select auth.uid())
    or (public.on_team(team_key) and not public.blocked_between(posted_by) and not public.report_hidden('media_link', id::text)));
drop policy if exists "Team parents add media links" on public.team_media_links;
create policy "Team parents add media links" on public.team_media_links for insert to authenticated
  with check (public.on_team(team_key) and posted_by = (select auth.uid()));
drop policy if exists "Posters change media links" on public.team_media_links;
create policy "Posters change media links" on public.team_media_links for update to authenticated
  using (posted_by = (select auth.uid())) with check (posted_by = (select auth.uid()));
drop policy if exists "Posters remove media links" on public.team_media_links;
create policy "Posters remove media links" on public.team_media_links for delete to authenticated
  using (posted_by = (select auth.uid()));

-- Media links can be reported like carpool posts.
alter table public.content_reports drop constraint if exists content_reports_kind_check;
alter table public.content_reports add constraint content_reports_kind_check
  check (kind in ('carpool_post', 'carpool_reply', 'family_profile', 'media_link'));

-- Old sign-ups and game details go with old carpool posts (a week after the event).
create or replace function public.purge_old_carpool()
returns void
language sql security definer
set search_path = ''
as $$
  delete from public.carpool_posts
  where (event_start is not null and event_start < now() - interval '7 days')
     or (event_start is null and created_at < now() - interval '30 days');
  delete from public.event_signups where coalesce(event_start, created_at) < now() - interval '7 days';
  delete from public.event_details where updated_at < now() - interval '120 days';
$$;
