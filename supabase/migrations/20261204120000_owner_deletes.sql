-- Purpose: owners delete their OWN profiles and versions (My Profiles and the profile page: "Delete profile",
-- "Delete Version N"). Until now only an admin could delete (profiles_admin_all, profile_versions_admin_delete).
--
-- Added: two functions, the only way a non-admin deletes anything:
--   * delete_own_profile(p_profile_id): the profile, with every version and child row (by the existing cascades).
--   * delete_own_version(p_version_id): one version. When it is the profile's LAST version the whole profile goes
--     instead. When it was the profile's current version, the profile points at the newest remaining version and takes
--     that version's name.
-- Both:
--   * take the owner from auth.uid() (never from an argument) and refuse anyone else, WHATEVER their role: a lead, a
--     checker, a manager, even an admin calling them, deletes only their own. A missing row and someone else's row give
--     the same answer ("not found"), so ids cannot be probed;
--   * are SECURITY DEFINER with a fixed search_path, and executable by signed-in users only;
--   * lock the caller's profile row first, so a delete and a save on the same profile run one after the other;
--   * write one audit_log row (metadata only: action, entity, id).
-- A deleted primary profile simply leaves the owner with no primary: no other profile is picked.
-- Version numbers: the next save still takes the highest remaining number + 1 (so deleting the newest version frees its
-- number for the next save).
--
-- Not changed: every table policy and grant. Direct DELETE on profiles / profile_versions stays admin-only, as before.

create function public.delete_own_profile(p_profile_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_owner uuid;
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;
  select owner_id into v_owner from public.profiles where id = p_profile_id for update;
  if v_owner is null or v_owner <> v_uid then
    raise exception 'Profile not found' using errcode = 'P0002';
  end if;
  delete from public.profiles where id = p_profile_id;
  insert into public.audit_log (actor_id, action, entity, entity_id) values (v_uid, 'delete_profile', 'profile', p_profile_id);
end;
$$;

create function public.delete_own_version(p_version_id uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_profile_id uuid;
  v_owner uuid;
  v_current uuid;
  v_remaining int;
  v_next record;
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;
  select profile_id into v_profile_id from public.profile_versions where id = p_version_id;
  if v_profile_id is null then
    raise exception 'Version not found' using errcode = 'P0002';
  end if;
  select owner_id, current_version_id into v_owner, v_current from public.profiles where id = v_profile_id for update;
  if v_owner is null or v_owner <> v_uid then
    raise exception 'Version not found' using errcode = 'P0002';
  end if;

  select count(*) into v_remaining from public.profile_versions where profile_id = v_profile_id and id <> p_version_id;
  if v_remaining = 0 then
    -- the last version: the profile goes with it
    delete from public.profiles where id = v_profile_id;
    insert into public.audit_log (actor_id, action, entity, entity_id) values (v_uid, 'delete_profile', 'profile', v_profile_id);
    return jsonb_build_object('profileDeleted', true, 'profileId', v_profile_id);
  end if;

  delete from public.profile_versions where id = p_version_id;
  if v_current is null or v_current = p_version_id then
    select id, name into v_next from public.profile_versions where profile_id = v_profile_id order by version_no desc limit 1;
    update public.profiles
       set current_version_id = v_next.id,
           candidate_name = coalesce(nullif(btrim(v_next.name), ''), candidate_name),
           updated_at = now()
     where id = v_profile_id;
  end if;
  insert into public.audit_log (actor_id, action, entity, entity_id) values (v_uid, 'delete_version', 'profile_version', p_version_id);
  return jsonb_build_object('profileDeleted', false, 'profileId', v_profile_id);
end;
$$;

revoke all on function public.delete_own_profile(uuid), public.delete_own_version(uuid) from public, anon;
grant execute on function public.delete_own_profile(uuid), public.delete_own_version(uuid) to authenticated;
