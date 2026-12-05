-- Rink Wi-Fi: public guest Wi-Fi networks and passwords that parents post for a rink.
-- Every signed-in Sideline user can see them; only the poster can remove a post.
-- Run once in the Supabase dashboard: SQL Editor → New query → paste → Run.

create table if not exists public.rink_wifi (
  id uuid primary key default gen_random_uuid(),
  -- Sideline's rink key (from the schedule's location, see src/lib/rinks.ts) and its display name.
  rink_key text not null check (char_length(rink_key) between 1 and 120),
  rink_name text not null check (char_length(rink_name) between 1 and 120),
  network text not null check (char_length(network) between 1 and 64),
  -- Empty for an open network.
  password text not null default '' check (char_length(password) <= 128),
  note text check (char_length(note) <= 200),
  posted_by uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists rink_wifi_rink on public.rink_wifi (rink_key, created_at desc);

alter table public.rink_wifi enable row level security;

grant select, delete on public.rink_wifi to authenticated;
grant insert (rink_key, rink_name, network, password, note) on public.rink_wifi to authenticated;

drop policy if exists "Signed-in users can see rink Wi-Fi" on public.rink_wifi;
create policy "Signed-in users can see rink Wi-Fi" on public.rink_wifi
  for select to authenticated using (true);

drop policy if exists "Users post Wi-Fi as themselves" on public.rink_wifi;
create policy "Users post Wi-Fi as themselves" on public.rink_wifi
  for insert to authenticated with check (posted_by = (select auth.uid()));

drop policy if exists "Users remove their own Wi-Fi posts" on public.rink_wifi;
create policy "Users remove their own Wi-Fi posts" on public.rink_wifi
  for delete to authenticated using (posted_by = (select auth.uid()));
