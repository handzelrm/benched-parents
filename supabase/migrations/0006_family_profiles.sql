-- Family profiles: a family's parents and kids, linked to the player(s) they belong to on a
-- team, so other parents on that team can see who's who. Only Sideline parents who have that team
-- connected (team_links, 0005) see it. You and a co-parent in your shared family (0004) can edit it.
-- Run once after 0005: SQL Editor → New query → paste → Run.

create table if not exists public.family_profiles (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null unique default auth.uid() references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  -- [{ "name": "Rob", "role": "Dad" }]
  parents jsonb not null default '[]' check (jsonb_typeof(parents) = 'array' and jsonb_array_length(parents) <= 6 and pg_column_size(parents) < 4000),
  -- [{ "name": "Jonah", "note": "10U Penguins" }]
  kids jsonb not null default '[]' check (jsonb_typeof(kids) = 'array' and jsonb_array_length(kids) <= 10 and pg_column_size(kids) < 4000),
  note text check (char_length(note) <= 200),
  updated_at timestamptz not null default now()
);
alter table public.family_profiles enable row level security;

-- The player(s) on a team this family belongs to. player_key is the roster id from the team's
-- source, or "name:<first last>" for teams without a roster.
create table if not exists public.family_players (
  profile_id uuid not null references public.family_profiles (id) on delete cascade,
  team_key text not null check (char_length(team_key) between 1 and 300),
  player_key text not null check (char_length(player_key) between 1 and 120),
  player_name text not null check (char_length(player_name) between 1 and 80),
  jersey text check (char_length(jersey) <= 4),
  primary key (profile_id, team_key, player_key)
);
create index if not exists family_players_team on public.family_players (team_key);
alter table public.family_players enable row level security;

-- You, or a co-parent in your shared family.
create or replace function public.same_family(u uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$ select u = auth.uid() or exists (
  select 1 from public.family_members m where m.user_id = u and m.family_id = public.my_family_id()) $$;
revoke all on function public.same_family(uuid) from public, anon;
grant execute on function public.same_family(uuid) to authenticated;

create or replace function public.can_edit_family_profile(p uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$ select exists (select 1 from public.family_profiles f where f.id = p and public.same_family(f.owner)) $$;
revoke all on function public.can_edit_family_profile(uuid) from public, anon;
grant execute on function public.can_edit_family_profile(uuid) to authenticated;

-- Is this family linked to a player on one of my teams?
create or replace function public.family_on_my_team(p uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$ select exists (select 1 from public.family_players x where x.profile_id = p and public.on_team(x.team_key)) $$;
revoke all on function public.family_on_my_team(uuid) from public, anon;
grant execute on function public.family_on_my_team(uuid) to authenticated;

create or replace function public.touch_family_profile()
returns trigger
language plpgsql
set search_path = ''
as $$ begin new.updated_at := now(); return new; end; $$;
drop trigger if exists family_profiles_touch on public.family_profiles;
create trigger family_profiles_touch before update on public.family_profiles for each row execute function public.touch_family_profile();

grant select, delete, insert (name, parents, kids, note), update (name, parents, kids, note) on public.family_profiles to authenticated;
drop policy if exists "Family and team parents see profiles" on public.family_profiles;
create policy "Family and team parents see profiles" on public.family_profiles for select to authenticated
  using (public.same_family(owner) or public.family_on_my_team(id));
drop policy if exists "Users create their family profile" on public.family_profiles;
create policy "Users create their family profile" on public.family_profiles for insert to authenticated
  with check (owner = (select auth.uid()));
drop policy if exists "Family changes its profile" on public.family_profiles;
create policy "Family changes its profile" on public.family_profiles for update to authenticated
  using (public.same_family(owner)) with check (public.same_family(owner));
drop policy if exists "Family removes its profile" on public.family_profiles;
create policy "Family removes its profile" on public.family_profiles for delete to authenticated
  using (public.same_family(owner));

grant select, delete, insert (profile_id, team_key, player_key, player_name, jersey),
  update (profile_id, team_key, player_key, player_name, jersey) on public.family_players to authenticated;
drop policy if exists "Family and team parents see player links" on public.family_players;
create policy "Family and team parents see player links" on public.family_players for select to authenticated
  using (public.can_edit_family_profile(profile_id) or public.on_team(team_key));
drop policy if exists "Family links its players" on public.family_players;
create policy "Family links its players" on public.family_players for insert to authenticated
  with check (public.can_edit_family_profile(profile_id) and public.on_team(team_key));
drop policy if exists "Family changes its player links" on public.family_players;
create policy "Family changes its player links" on public.family_players for update to authenticated
  using (public.can_edit_family_profile(profile_id))
  with check (public.can_edit_family_profile(profile_id) and public.on_team(team_key));
drop policy if exists "Family removes its player links" on public.family_players;
create policy "Family removes its player links" on public.family_players for delete to authenticated
  using (public.can_edit_family_profile(profile_id));
