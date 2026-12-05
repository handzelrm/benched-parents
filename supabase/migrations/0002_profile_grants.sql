-- Lets signed-in users read usernames (and change their own), as the row rules allow.
-- Newer Supabase projects don't grant new tables to the app automatically, so 0001 alone left
-- the profiles table unreadable from the app. Run once in SQL Editor.
grant select on public.profiles to authenticated;
grant update (username) on public.profiles to authenticated;
