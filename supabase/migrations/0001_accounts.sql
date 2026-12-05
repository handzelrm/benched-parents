-- Sideline accounts: a public username per user, picked at sign-up.
-- Run once in the Supabase dashboard: SQL Editor → New query → paste → Run.
-- Supabase Auth itself stores emails and (hashed) passwords; this only adds the profile.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null check (username ~ '^[A-Za-z0-9_.]{3,24}$'),
  created_at timestamptz not null default now()
);

-- Usernames are unique ignoring case ("AverysDad" and "averysdad" are the same name).
create unique index if not exists profiles_username_lower on public.profiles (lower(username));

alter table public.profiles enable row level security;

-- Newer Supabase projects don't expose new tables to the app automatically: grant it explicitly.
-- The row rules below still decide which rows each user can see or change.
grant select on public.profiles to authenticated;
grant update (username) on public.profiles to authenticated;

drop policy if exists "Signed-in users can see usernames" on public.profiles;
create policy "Signed-in users can see usernames" on public.profiles
  for select to authenticated using (true);

drop policy if exists "Users can rename themselves" on public.profiles;
create policy "Users can rename themselves" on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Creates the profile when Supabase creates the user, from the username sent with sign-up.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, username)
  values (new.id, new.raw_user_meta_data ->> 'username');
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Lets the sign-up screen say "that username is taken" before creating the account.
-- Returns only true/false, never anyone's email.
create or replace function public.username_available(name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (select 1 from public.profiles where lower(username) = lower(name));
$$;

revoke all on function public.username_available(text) from public;
grant execute on function public.username_available(text) to anon, authenticated;

-- "Delete my account" in the app: removes the signed-in user (and, through the cascade, their
-- profile). Google Play requires in-app account deletion.
create or replace function public.delete_my_account()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from auth.users where id = (select auth.uid());
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
