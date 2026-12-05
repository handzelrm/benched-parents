-- Sharing: rink ratings for everyone, Wi-Fi reports and "still works", families (co-parents
-- sharing kids and teams) and carpool. Run once after 0003, in the Supabase dashboard:
-- SQL Editor → New query → paste → Run. Safe to run again.

-- ---------------------------------------------------------------------------------------------
-- Rink ratings. Each parent's star scores per rink; everyone signed in sees the averages.
-- Notes stay on the phone and are never uploaded.
create table if not exists public.rink_ratings (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  rink_key text not null check (char_length(rink_key) between 1 and 120),
  rink_name text not null check (char_length(rink_name) between 1 and 120),
  scores jsonb not null default '{}' check (jsonb_typeof(scores) = 'object'),
  updated_at timestamptz not null default now(),
  primary key (user_id, rink_key)
);
create index if not exists rink_ratings_rink on public.rink_ratings (rink_key);
alter table public.rink_ratings enable row level security;
grant select, delete on public.rink_ratings to authenticated;
-- Upserts send every column, so update covers rink_key too (the row rules still pin user_id).
grant insert (rink_key, rink_name, scores, updated_at), update (rink_key, rink_name, scores, updated_at) on public.rink_ratings to authenticated;

drop policy if exists "Signed-in users can see ratings" on public.rink_ratings;
create policy "Signed-in users can see ratings" on public.rink_ratings for select to authenticated using (true);
drop policy if exists "Users rate as themselves" on public.rink_ratings;
create policy "Users rate as themselves" on public.rink_ratings for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "Users change their own ratings" on public.rink_ratings;
create policy "Users change their own ratings" on public.rink_ratings for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "Users remove their own ratings" on public.rink_ratings;
create policy "Users remove their own ratings" on public.rink_ratings for delete to authenticated using (user_id = (select auth.uid()));

-- Average score per category, and how many parents rated, for the given rinks.
create or replace function public.rink_rating_summary(keys text[])
returns table (rink_key text, category text, average numeric, raters bigint)
language sql stable
set search_path = ''
as $$
  select r.rink_key, s.key, round(avg((s.value)::numeric), 2), count(*)
  from public.rink_ratings r, jsonb_each_text(r.scores) s
  where r.rink_key = any (keys) and s.value ~ '^[1-5]$'
  group by r.rink_key, s.key
  union all
  select r.rink_key, '_parents', null, count(*) from public.rink_ratings r
  where r.rink_key = any (keys) group by r.rink_key;
$$;
revoke all on function public.rink_rating_summary(text[]) from public, anon;
grant execute on function public.rink_rating_summary(text[]) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Wi-Fi: "still works" taps and reports. A report hides the post from the person who reported it
-- right away; three reports hide it from everyone except the poster. Reports are in the
-- wifi_reports table (Table Editor) for the app owner to review.
create table if not exists public.wifi_confirms (
  post_id uuid not null references public.rink_wifi (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
alter table public.wifi_confirms enable row level security;
grant select, insert (post_id), delete on public.wifi_confirms to authenticated;
drop policy if exists "Signed-in users see confirmations" on public.wifi_confirms;
create policy "Signed-in users see confirmations" on public.wifi_confirms for select to authenticated using (true);
drop policy if exists "Users confirm as themselves" on public.wifi_confirms;
create policy "Users confirm as themselves" on public.wifi_confirms for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "Users undo their own confirmation" on public.wifi_confirms;
create policy "Users undo their own confirmation" on public.wifi_confirms for delete to authenticated using (user_id = (select auth.uid()));

create table if not exists public.wifi_reports (
  post_id uuid not null references public.rink_wifi (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  reason text not null check (reason in ('not_public', 'wrong', 'offensive', 'other')),
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
alter table public.wifi_reports enable row level security;
grant select, insert (post_id, reason) on public.wifi_reports to authenticated;
drop policy if exists "Users see their own reports" on public.wifi_reports;
create policy "Users see their own reports" on public.wifi_reports for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "Users report as themselves" on public.wifi_reports;
create policy "Users report as themselves" on public.wifi_reports for insert to authenticated with check (user_id = (select auth.uid()));

-- Whether a post is hidden for the current user (counts every report, which users can't read).
create or replace function public.wifi_hidden(post uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.wifi_reports where post_id = post and user_id = auth.uid())
      or (select count(*) from public.wifi_reports where post_id = post) >= 3;
$$;
revoke all on function public.wifi_hidden(uuid) from public, anon;
grant execute on function public.wifi_hidden(uuid) to authenticated;

drop policy if exists "Signed-in users can see rink Wi-Fi" on public.rink_wifi;
create policy "Signed-in users can see rink Wi-Fi" on public.rink_wifi for select to authenticated
  using (posted_by = (select auth.uid()) or not public.wifi_hidden(id));

-- ---------------------------------------------------------------------------------------------
-- Families: parents who share kids, team assignments and stats. One family per user. The shared
-- settings are one JSON document; each phone keeps its own team connections.
create table if not exists public.families (
  id uuid primary key default gen_random_uuid(),
  invite_code text not null unique,
  data jsonb not null default '{}' check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 500000),
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create table if not exists public.family_members (
  family_id uuid not null references public.families (id) on delete cascade,
  user_id uuid not null unique references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (family_id, user_id)
);
alter table public.families enable row level security;
alter table public.family_members enable row level security;

create or replace function public.my_family_id()
returns uuid
language sql stable security definer
set search_path = ''
as $$ select family_id from public.family_members where user_id = auth.uid() $$;
revoke all on function public.my_family_id() from public, anon;
grant execute on function public.my_family_id() to authenticated;

grant select, update (data) on public.families to authenticated;
grant select on public.family_members to authenticated;

drop policy if exists "Members see their family" on public.families;
create policy "Members see their family" on public.families for select to authenticated using (id = public.my_family_id());
drop policy if exists "Members change their family" on public.families;
create policy "Members change their family" on public.families for update to authenticated
  using (id = public.my_family_id()) with check (id = public.my_family_id());
drop policy if exists "Members see each other" on public.family_members;
create policy "Members see each other" on public.family_members for select to authenticated using (family_id = public.my_family_id());

create or replace function public.touch_family()
returns trigger
language plpgsql
set search_path = ''
as $$ begin new.updated_at := now(); new.updated_by := auth.uid(); return new; end; $$;
drop trigger if exists families_touch on public.families;
create trigger families_touch before update on public.families for each row execute function public.touch_family();

-- Six letters and digits, without look-alikes (0/O, 1/I/L).
create or replace function public.new_family_code()
returns text
language sql volatile
set search_path = ''
as $$
  select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + floor(random() * 31)::int, 1), '')
  from generate_series(1, 6);
$$;

create or replace function public.create_family(initial jsonb)
returns text
language plpgsql volatile security definer
set search_path = ''
as $$
declare fam uuid; code text;
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  if exists (select 1 from public.family_members where user_id = auth.uid()) then
    raise exception 'You are already in a family. Leave it first.';
  end if;
  loop
    code := public.new_family_code();
    exit when not exists (select 1 from public.families where invite_code = code);
  end loop;
  insert into public.families (invite_code, data, updated_by) values (code, coalesce(initial, '{}'), auth.uid()) returning id into fam;
  insert into public.family_members (family_id, user_id) values (fam, auth.uid());
  return code;
end;
$$;

create or replace function public.join_family(code text)
returns uuid
language plpgsql volatile security definer
set search_path = ''
as $$
declare fam uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  select id into fam from public.families where invite_code = upper(trim(code));
  if fam is null then raise exception 'No family has that code. Check it and try again.'; end if;
  if exists (select 1 from public.family_members where user_id = auth.uid() and family_id <> fam) then
    raise exception 'You are already in a family. Leave it first.';
  end if;
  insert into public.family_members (family_id, user_id) values (fam, auth.uid()) on conflict do nothing;
  return fam;
end;
$$;

create or replace function public.leave_family()
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare fam uuid;
begin
  delete from public.family_members where user_id = auth.uid() returning family_id into fam;
  delete from public.families f where f.id = fam and not exists (select 1 from public.family_members m where m.family_id = fam);
end;
$$;

create or replace function public.new_invite_code()
returns text
language plpgsql volatile security definer
set search_path = ''
as $$
declare code text; fam uuid := public.my_family_id();
begin
  if fam is null then raise exception 'You are not in a family.'; end if;
  loop
    code := public.new_family_code();
    exit when not exists (select 1 from public.families where invite_code = code);
  end loop;
  update public.families set invite_code = code where id = fam;
  return code;
end;
$$;

revoke all on function public.create_family(jsonb), public.join_family(text), public.leave_family(), public.new_invite_code(), public.new_family_code() from public, anon;
grant execute on function public.create_family(jsonb), public.join_family(text), public.leave_family(), public.new_invite_code() to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Carpool: who's driving to an event, shared inside the family.
create table if not exists public.carpool (
  family_id uuid not null default public.my_family_id() references public.families (id) on delete cascade,
  event_key text not null check (char_length(event_key) between 1 and 200),
  driver text not null check (char_length(driver) between 1 and 40),
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  primary key (family_id, event_key)
);
alter table public.carpool enable row level security;
grant select, delete, insert (event_key, driver, updated_at), update (event_key, driver, updated_at) on public.carpool to authenticated;
drop policy if exists "Family sees its carpool" on public.carpool;
create policy "Family sees its carpool" on public.carpool for select to authenticated using (family_id = public.my_family_id());
drop policy if exists "Family adds carpool" on public.carpool;
create policy "Family adds carpool" on public.carpool for insert to authenticated with check (family_id = public.my_family_id());
drop policy if exists "Family changes carpool" on public.carpool;
create policy "Family changes carpool" on public.carpool for update to authenticated
  using (family_id = public.my_family_id()) with check (family_id = public.my_family_id());
drop policy if exists "Family removes carpool" on public.carpool;
create policy "Family removes carpool" on public.carpool for delete to authenticated using (family_id = public.my_family_id());
