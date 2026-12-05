-- Carpool board: parents on the same team ask for rides or offer seats, for one event or for the
-- team in general, to the event, home from it, or both. Only Sideline parents who have that team
-- connected see its board. Run once after 0004: SQL Editor → New query → paste → Run.

-- Which teams each parent has connected in Sideline (by the team's id in its source, like
-- "teamsnap:123"). The app adds these itself; they decide whose board a parent can see.
create table if not exists public.team_links (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  team_key text not null check (char_length(team_key) between 1 and 300),
  team_name text not null check (char_length(team_name) between 1 and 120),
  updated_at timestamptz not null default now(),
  primary key (user_id, team_key)
);
alter table public.team_links enable row level security;
grant select, delete, insert (team_key, team_name, updated_at), update (team_key, team_name, updated_at) on public.team_links to authenticated;
drop policy if exists "Users see their own team links" on public.team_links;
create policy "Users see their own team links" on public.team_links for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "Users add their own team links" on public.team_links;
create policy "Users add their own team links" on public.team_links for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "Users change their own team links" on public.team_links;
create policy "Users change their own team links" on public.team_links for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "Users remove their own team links" on public.team_links;
create policy "Users remove their own team links" on public.team_links for delete to authenticated using (user_id = (select auth.uid()));

create or replace function public.on_team(key text)
returns boolean
language sql stable security definer
set search_path = ''
as $$ select exists (select 1 from public.team_links where team_key = key and user_id = auth.uid()) $$;
revoke all on function public.on_team(text) from public, anon;
grant execute on function public.on_team(text) to authenticated;

create table if not exists public.carpool_posts (
  id uuid primary key default gen_random_uuid(),
  team_key text not null check (char_length(team_key) between 1 and 300),
  -- The event (its id in its source), or null for the team in general ("Tuesday practices").
  event_key text check (char_length(event_key) <= 200),
  event_title text check (char_length(event_title) <= 160),
  event_start timestamptz,
  kind text not null check (kind in ('need', 'offer')),
  direction text not null check (direction in ('to', 'from', 'round')),
  -- need: kids who need a ride; offer: seats for other kids.
  seats smallint not null check (seats between 1 and 8),
  note text check (char_length(note) <= 300),
  closed boolean not null default false,
  posted_by uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists carpool_posts_team on public.carpool_posts (team_key, event_start);
alter table public.carpool_posts enable row level security;
grant select, delete, insert (team_key, event_key, event_title, event_start, kind, direction, seats, note), update (closed, seats, note) on public.carpool_posts to authenticated;

drop policy if exists "Team parents see the board" on public.carpool_posts;
create policy "Team parents see the board" on public.carpool_posts for select to authenticated
  using (posted_by = (select auth.uid()) or public.on_team(team_key));
drop policy if exists "Team parents post as themselves" on public.carpool_posts;
create policy "Team parents post as themselves" on public.carpool_posts for insert to authenticated
  with check (posted_by = (select auth.uid()) and public.on_team(team_key));
drop policy if exists "Posters change their posts" on public.carpool_posts;
create policy "Posters change their posts" on public.carpool_posts for update to authenticated
  using (posted_by = (select auth.uid())) with check (posted_by = (select auth.uid()));
drop policy if exists "Posters remove their posts" on public.carpool_posts;
create policy "Posters remove their posts" on public.carpool_posts for delete to authenticated using (posted_by = (select auth.uid()));

-- Answers: "I can drive" to a request, or "please take my kid(s)" to an offer.
create table if not exists public.carpool_replies (
  post_id uuid not null references public.carpool_posts (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  seats smallint not null check (seats between 1 and 8),
  direction text not null check (direction in ('to', 'from', 'round')),
  note text check (char_length(note) <= 300),
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
alter table public.carpool_replies enable row level security;
grant select, delete, insert (post_id, seats, direction, note), update (post_id, seats, direction, note) on public.carpool_replies to authenticated;

create or replace function public.carpool_post_team(post uuid)
returns text
language sql stable security definer
set search_path = ''
as $$ select team_key from public.carpool_posts where id = post $$;
revoke all on function public.carpool_post_team(uuid) from public, anon;
grant execute on function public.carpool_post_team(uuid) to authenticated;

drop policy if exists "Team parents see replies" on public.carpool_replies;
create policy "Team parents see replies" on public.carpool_replies for select to authenticated
  using (user_id = (select auth.uid()) or public.on_team(public.carpool_post_team(post_id)));
drop policy if exists "Team parents reply as themselves" on public.carpool_replies;
create policy "Team parents reply as themselves" on public.carpool_replies for insert to authenticated
  with check (user_id = (select auth.uid()) and public.on_team(public.carpool_post_team(post_id)));
drop policy if exists "Repliers change their reply" on public.carpool_replies;
create policy "Repliers change their reply" on public.carpool_replies for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "Repliers and posters remove replies" on public.carpool_replies;
create policy "Repliers and posters remove replies" on public.carpool_replies for delete to authenticated
  using (user_id = (select auth.uid())
    or exists (select 1 from public.carpool_posts p where p.id = post_id and p.posted_by = (select auth.uid())));
