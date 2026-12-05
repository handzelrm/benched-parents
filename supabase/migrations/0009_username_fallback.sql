-- Accounts created outside the app (Supabase dashboard → Authentication → Add user, for example a
-- Play Store reviewer account) have no username in their sign-up data. Give those a generated one
-- (user_ plus 10 characters of the account id) instead of failing with "Database error creating new user".
-- Sign-ups from the app keep the username the parent picked.
-- Run once after 0008: SQL Editor → New query → paste → Run.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, username)
  values (new.id, coalesce(nullif(new.raw_user_meta_data ->> 'username', ''),
                           'user_' || substr(replace(new.id::text, '-', ''), 1, 10)));
  return new;
end;
$$;
