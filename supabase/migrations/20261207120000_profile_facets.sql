-- Purpose: what the Profile Hub team list needs from PRIMARY profiles to filter a LEAD's view by Experience and Technology (the Teams
-- data has neither): for each of the given emails that owns a primary profile with a current version, its job title, the raw
-- experience line, and the technologies named in it (rated skills, plain skills, tools, and every project's technologies; distinct,
-- case-insensitive). A row exists only for people WITH a primary profile, so the team list also uses it for its Profile Yes / No.
--
--   team_profile_facets(emails)  leads: people with reportees in the Teams data, whom only the server can recognise (the server
--                                decides first, lib/teamAccess.ts) and whose app role may be team_member, so Row Level Security
--                                alone would show them only their own profile. EXECUTE for service_role only (signed-in users,
--                                anon and PUBLIC are revoked), like the other lead reads (20261122120000_lead_profile_reads.sql).
--
-- Managers and admins do NOT need this function: they read the same data through their own session and the existing tables
-- (lib/db/profilesCore.ts profileFacetsAs). Without this migration a lead simply sees the team list without the Experience /
-- Technology filters ("Profile details unavailable"); nothing else depends on it.
--
-- Read-only (stable), at most 5000 emails per call (more returns nothing: the server asks in chunks), no table grant changes.
-- The experience line is returned as written: it is free text (lib/schemas.ts only checks it is not empty), and the app's one
-- parser (lib/experience.ts) reads it. ADDITIVE ONLY: one new function; alters nothing that exists. Re-runnable.

begin;

create or replace function public.team_profile_facets(p_emails text[])
returns table (email text, job_title text, experience_summary text, technologies text[])
language sql stable security definer set search_path = public, pg_temp as $$
  with owners as (
    select lower(u.email) as email, p.current_version_id as vid
    from public.profiles p join public.app_users u on u.id = p.owner_id
    where p.is_primary and p.current_version_id is not null
      and cardinality(p_emails) <= 5000
      and lower(u.email) = any (select lower(btrim(e)) from unnest(p_emails) e)
  )
  select o.email, v.job_title, v.experience_summary,
    coalesce((
      select array_agg(t.name order by t.lname)
      from (
        select min(x.name) as name, x.lname
        from (
          select btrim(s.name) as name, lower(btrim(s.name)) as lname
          from public.version_skills s where s.version_id = o.vid
          union all
          select btrim(i.value), lower(btrim(i.value))
          from public.version_list_items i where i.version_id = o.vid and i.kind in ('skill_plain', 'tool')
          union all
          select btrim(pt.name), lower(btrim(pt.name))
          from public.version_projects vp join public.project_technologies pt on pt.project_id = vp.id
          where vp.version_id = o.vid
        ) x
        where x.lname <> ''
        group by x.lname
      ) t
    ), '{}') as technologies
  from owners o join public.profile_versions v on v.id = o.vid
$$;

revoke all on function public.team_profile_facets(text[]) from public, anon, authenticated;
grant execute on function public.team_profile_facets(text[]) to service_role;

commit;
