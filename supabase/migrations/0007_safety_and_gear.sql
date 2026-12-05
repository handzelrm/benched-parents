-- Report and block (carpool posts, replies, family profiles), clearing out old carpool posts,
-- sharing a phone number with one carpool parent, and the family gear checklist.
-- Run once after 0006: SQL Editor → New query → paste → Run.

-- ---------------------------------------------------------------------------------------------
-- Blocking: neither parent sees the other's carpool posts, replies or family profile.
create table if not exists public.user_blocks (
  blocker uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  blocked uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);
alter table public.user_blocks enable row level security;
grant select, delete, insert (blocked) on public.user_blocks to authenticated;
drop policy if exists "Users see their blocks" on public.user_blocks;
create policy "Users see their blocks" on public.user_blocks for select to authenticated using (blocker = (select auth.uid()));
drop policy if exists "Users block" on public.user_blocks;
create policy "Users block" on public.user_blocks for insert to authenticated with check (blocker = (select auth.uid()));
drop policy if exists "Users unblock" on public.user_blocks;
create policy "Users unblock" on public.user_blocks for delete to authenticated using (blocker = (select auth.uid()));

create or replace function public.blocked_between(u uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$ select exists (select 1 from public.user_blocks b
  where (b.blocker = auth.uid() and b.blocked = u) or (b.blocker = u and b.blocked = auth.uid())) $$;
revoke all on function public.blocked_between(uuid) from public, anon;
grant execute on function public.blocked_between(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Reports. Three different parents reporting the same thing hides it for everyone but its owner.
create table if not exists public.content_reports (
  id uuid primary key default gen_random_uuid(),
  reporter uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('carpool_post', 'carpool_reply', 'family_profile')),
  target_id text not null check (char_length(target_id) between 1 and 200),
  target_user uuid references public.profiles (id) on delete cascade,
  reason text not null check (reason in ('spam', 'inappropriate', 'not_on_team', 'safety', 'other')),
  note text check (char_length(note) <= 300),
  created_at timestamptz not null default now(),
  unique (reporter, kind, target_id)
);
alter table public.content_reports enable row level security;
grant select, insert (kind, target_id, target_user, reason, note) on public.content_reports to authenticated;
drop policy if exists "Users see their reports" on public.content_reports;
create policy "Users see their reports" on public.content_reports for select to authenticated using (reporter = (select auth.uid()));
drop policy if exists "Users report" on public.content_reports;
create policy "Users report" on public.content_reports for insert to authenticated with check (reporter = (select auth.uid()));

create or replace function public.report_hidden(k text, target text)
returns boolean
language sql stable security definer
set search_path = ''
as $$ select (select count(distinct reporter) from public.content_reports where kind = k and target_id = target) >= 3 $$;
revoke all on function public.report_hidden(text, text) from public, anon;
grant execute on function public.report_hidden(text, text) to authenticated;

-- Board and profile visibility, now leaving out blocked parents and reported content.
drop policy if exists "Team parents see the board" on public.carpool_posts;
create policy "Team parents see the board" on public.carpool_posts for select to authenticated
  using (posted_by = (select auth.uid())
    or (public.on_team(team_key) and not public.blocked_between(posted_by) and not public.report_hidden('carpool_post', id::text)));

drop policy if exists "Team parents see replies" on public.carpool_replies;
create policy "Team parents see replies" on public.carpool_replies for select to authenticated
  using (user_id = (select auth.uid())
    or (public.on_team(public.carpool_post_team(post_id)) and not public.blocked_between(user_id)
      and not public.report_hidden('carpool_reply', post_id::text || ':' || user_id::text)));

drop policy if exists "Family and team parents see profiles" on public.family_profiles;
create policy "Family and team parents see profiles" on public.family_profiles for select to authenticated
  using (public.same_family(owner)
    or (public.family_on_my_team(id) and not public.blocked_between(owner) and not public.report_hidden('family_profile', id::text)));

-- ---------------------------------------------------------------------------------------------
-- Old carpool posts: gone a week after their event, general posts after 30 days. The app calls
-- this now and then; pg_cron runs it nightly too when the project has it.
create or replace function public.purge_old_carpool()
returns void
language sql security definer
set search_path = ''
as $$
  delete from public.carpool_posts
  where (event_start is not null and event_start < now() - interval '7 days')
     or (event_start is null and created_at < now() - interval '30 days');
$$;
revoke all on function public.purge_old_carpool() from public, anon;
grant execute on function public.purge_old_carpool() to authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('sideline-purge-carpool', '17 4 * * *', 'select public.purge_old_carpool()');
  end if;
end $$;

-- ---------------------------------------------------------------------------------------------
-- A phone number shared with one parent on a carpool post: only the two of them see it.
create table if not exists public.carpool_contacts (
  post_id uuid not null references public.carpool_posts (id) on delete cascade,
  from_user uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  to_user uuid not null references public.profiles (id) on delete cascade,
  phone text not null check (char_length(phone) between 7 and 25 and phone ~ '^[0-9+() .-]+$'),
  created_at timestamptz not null default now(),
  primary key (post_id, from_user, to_user),
  check (from_user <> to_user)
);
alter table public.carpool_contacts enable row level security;
grant select, delete, insert (post_id, to_user, phone), update (post_id, to_user, phone) on public.carpool_contacts to authenticated;

-- The poster and a replier of a post (in either direction).
create or replace function public.carpool_pair(post uuid, a uuid, b uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$ select exists (select 1 from public.carpool_posts p where p.id = post and (
  (p.posted_by = a and exists (select 1 from public.carpool_replies r where r.post_id = post and r.user_id = b)) or
  (p.posted_by = b and exists (select 1 from public.carpool_replies r where r.post_id = post and r.user_id = a)))) $$;
revoke all on function public.carpool_pair(uuid, uuid, uuid) from public, anon;
grant execute on function public.carpool_pair(uuid, uuid, uuid) to authenticated;

drop policy if exists "Both parents see a shared number" on public.carpool_contacts;
create policy "Both parents see a shared number" on public.carpool_contacts for select to authenticated
  using (from_user = (select auth.uid()) or to_user = (select auth.uid()));
drop policy if exists "Parents share their number" on public.carpool_contacts;
create policy "Parents share their number" on public.carpool_contacts for insert to authenticated
  with check (from_user = (select auth.uid()) and public.carpool_pair(post_id, from_user, to_user) and not public.blocked_between(to_user));
drop policy if exists "Parents change their shared number" on public.carpool_contacts;
create policy "Parents change their shared number" on public.carpool_contacts for update to authenticated
  using (from_user = (select auth.uid())) with check (from_user = (select auth.uid()) and public.carpool_pair(post_id, from_user, to_user));
drop policy if exists "Parents take back their number" on public.carpool_contacts;
create policy "Parents take back their number" on public.carpool_contacts for delete to authenticated
  using (from_user = (select auth.uid()));

-- ---------------------------------------------------------------------------------------------
-- Gear checklist, shared by a family: the lists ("_lists") and what's packed for each event.
create table if not exists public.family_gear (
  family_id uuid not null default public.my_family_id() references public.families (id) on delete cascade,
  key text not null check (char_length(key) between 1 and 200),
  data jsonb not null check (pg_column_size(data) < 20000),
  updated_at timestamptz not null default now(),
  primary key (family_id, key)
);
alter table public.family_gear enable row level security;
grant select, delete, insert (key, data, updated_at), update (key, data, updated_at) on public.family_gear to authenticated;
drop policy if exists "Family sees its gear" on public.family_gear;
create policy "Family sees its gear" on public.family_gear for select to authenticated using (family_id = public.my_family_id());
drop policy if exists "Family adds gear" on public.family_gear;
create policy "Family adds gear" on public.family_gear for insert to authenticated with check (family_id = public.my_family_id());
drop policy if exists "Family changes gear" on public.family_gear;
create policy "Family changes gear" on public.family_gear for update to authenticated
  using (family_id = public.my_family_id()) with check (family_id = public.my_family_id());
drop policy if exists "Family removes gear" on public.family_gear;
create policy "Family removes gear" on public.family_gear for delete to authenticated using (family_id = public.my_family_id());
