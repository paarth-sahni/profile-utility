-- Purpose: when a person last signed in and when they last saved a profile, kept on their app_users row.
--   last_login_at    set on every real sign-in (the OAuth return, app/auth/callback/route.ts) by touch_last_login()
--   last_updated_at  set whenever the person's profile gets a new current version (a save), by a trigger on profiles
-- Both are nullable; existing people are filled once from what is already known (auth.users.last_sign_in_at and the newest
-- profiles.updated_at), only where empty.
--
-- Nobody can write these through the API: the column grant on app_users is still UPDATE (role) only. The only writers are the two
-- security-definer pieces below. The app_users guard trigger (rls_policies.sql) refuses every change except `role` for a signed-in
-- caller, which would also stop those definer pieces, so it now ignores these two columns (and nothing else changes in it).
--
-- ADDITIVE: two nullable columns, one replaced guard function (same rules plus the exemption), one function, one trigger.
-- Re-runnable. No profile or user data other than the two new columns is touched.

begin;

alter table public.app_users add column if not exists last_login_at timestamptz;
alter table public.app_users add column if not exists last_updated_at timestamptz;

-- one-time fill of the new columns (auth.uid() is null here, so the guard lets it through)
update public.app_users u
set last_login_at = a.last_sign_in_at
from auth.users a
where a.id = u.id and u.last_login_at is null and a.last_sign_in_at is not null;

update public.app_users u
set last_updated_at = s.newest
from (select owner_id, max(updated_at) as newest from public.profiles group by owner_id) s
where s.owner_id = u.id and u.last_updated_at is null;

-- the guard: as before (only `role` may change, only by an admin, never their own), except that the two stamp columns are ignored
create or replace function public.guard_app_user_update() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if (to_jsonb(new) - 'role' - 'last_login_at' - 'last_updated_at') is distinct from (to_jsonb(old) - 'role' - 'last_login_at' - 'last_updated_at') then
    raise exception 'Only the role of a user can be changed' using errcode = '42501';
  end if;
  if new.role is distinct from old.role
     and (old.id = auth.uid() or public.current_app_role() is distinct from 'admin') then
    raise exception 'Only an admin can change a role, and not their own' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- the caller's own sign-in time
create or replace function public.touch_last_login() returns void
language sql security definer set search_path = public, pg_temp as $$
  update public.app_users set last_login_at = now() where id = auth.uid()
$$;
revoke all on function public.touch_last_login() from public, anon;
grant execute on function public.touch_last_login() to authenticated;

-- the owner's last save: any profile that gets a (new) current version
create or replace function public._stamp_user_updated() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.app_users set last_updated_at = now() where id = new.owner_id;
  return new;
end;
$$;
revoke all on function public._stamp_user_updated() from public, anon, authenticated;

drop trigger if exists profiles_stamp_owner on public.profiles;
create trigger profiles_stamp_owner after insert or update of current_version_id on public.profiles
  for each row execute function public._stamp_user_updated();

commit;
