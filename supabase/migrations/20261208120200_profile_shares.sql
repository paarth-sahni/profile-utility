-- Purpose: sharing resumes inside the app ("Shared with you" in the Profile Hub). A share hands ONE saved version (an unchangeable
-- snapshot: versions are immutable) to ONE email address. Nothing is sent outside the system: no email, no link that works without a
-- sign-in; every read is checked against the signed-in person's own email.
--
-- A recipient gets no read access to profile tables (that would need new policies on a dozen tables). They read a share through
-- get_shared_version(), which hands out exactly that version. All writes go through the functions below; nobody has INSERT / UPDATE /
-- DELETE on profile_shares.
--
-- WHO MAY SEND
--   share_profile_versions        the signed-in person's own session: the OWNER of the version's profile (any version), or a manager /
--                                 admin for the current version of a primary profile (what the Profile Hub shows)
--   team_share_profile_versions   service role only, for LEADS and PEOPLE PARTNERS, whom only the server can recognise (the Teams data
--                                 says who leads whom): the server has already checked the targets; this re-checks that each version is
--                                 the current version of a primary profile
--   both end in _create_shares: recipients must be company addresses (or already have an account), not the sender; 1-25 versions x
--   1-25 recipients, message up to 500 characters; sending again revives a revoked share; one audit_log row per share.
--
-- Needs 20261208120000_people_partner_role.sql only for the role's name in the docs: nothing here mentions the enum value.
-- ADDITIVE ONLY: one new table and new functions; alters nothing that exists. Re-runnable.

begin;

create table if not exists public.profile_shares (
  id              uuid primary key default gen_random_uuid(),
  version_id      uuid not null references public.profile_versions (id) on delete cascade,
  profile_id      uuid not null references public.profiles (id) on delete cascade,
  sender_id       uuid not null references public.app_users (id) on delete cascade,
  recipient_email text not null check (recipient_email = lower(btrim(recipient_email)) and length(recipient_email) between 3 and 254),
  message         text not null default '' check (length(message) <= 500),
  created_at      timestamptz not null default now(),
  viewed_at       timestamptz,
  revoked_at      timestamptz,
  unique (version_id, recipient_email)
);
create index if not exists profile_shares_recipient_idx on public.profile_shares (recipient_email) where revoked_at is null;
create index if not exists profile_shares_sender_idx    on public.profile_shares (sender_id);
create index if not exists profile_shares_profile_idx   on public.profile_shares (profile_id);

alter table public.profile_shares enable row level security;

-- the signed-in person's email (security definer so a policy can use it without going through app_users' own policy)
create or replace function public.current_user_email() returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select lower(email) from public.app_users where id = auth.uid();
$$;

-- sender or recipient may read a row; nothing else is granted
revoke all on public.profile_shares from public, anon, authenticated;
grant select on public.profile_shares to authenticated;
drop policy if exists profile_shares_select on public.profile_shares;
create policy profile_shares_select on public.profile_shares for select to authenticated
  using (sender_id = (select auth.uid()) or recipient_email = (select public.current_user_email()));

------------------------------------------------------------------------------------------------
-- Internal routines (nobody can run them directly)
------------------------------------------------------------------------------------------------

-- a company address, or someone who already has an account (they passed the sign-up domain check)
create or replace function public._share_recipient_ok(p_email text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select p_email ~ '^[^@[:space:]]{1,64}@[^@[:space:]]{1,190}$'
     and (
       lower(split_part(p_email, '@', 2)) = (select lower(value) from public.app_settings where key = 'allowed_domain')
       or exists (select 1 from public.app_users u where lower(u.email) = lower(p_email))
     );
$$;

create or replace function public._create_shares(p_sender uuid, p_versions uuid[], p_recipients text[], p_message text) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_sender_email text;
  v_versions     uuid[];
  v_recips       text[];
  v_count        int;
begin
  select lower(email) into v_sender_email from public.app_users where id = p_sender;
  if v_sender_email is null then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select array_agg(distinct x) into v_versions from unnest(p_versions) x where x is not null;
  if v_versions is null or cardinality(v_versions) > 25 then
    raise exception 'Choose between 1 and 25 profiles' using errcode = '22023';
  end if;
  select array_agg(distinct lower(btrim(e))) into v_recips from unnest(p_recipients) e where btrim(e) <> '';
  if v_recips is null or cardinality(v_recips) > 25 then
    raise exception 'Choose between 1 and 25 recipients' using errcode = '22023';
  end if;
  if length(coalesce(p_message, '')) > 500 then
    raise exception 'The message is too long (500 characters at most)' using errcode = '22023';
  end if;
  if v_sender_email = any (v_recips) then
    raise exception 'You cannot share with yourself' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(v_recips) e where not public._share_recipient_ok(e)) then
    raise exception 'Every recipient must be an InfoBeans email address' using errcode = '22023';
  end if;

  with ins as (
    insert into public.profile_shares (version_id, profile_id, sender_id, recipient_email, message)
    select v.id, v.profile_id, p_sender, e, coalesce(p_message, '')
    from public.profile_versions v cross join unnest(v_recips) e
    where v.id = any (v_versions)
    on conflict (version_id, recipient_email) do update
      set sender_id = excluded.sender_id, message = excluded.message, created_at = now(), viewed_at = null, revoked_at = null
    returning id
  ), logged as (
    insert into public.audit_log (actor_id, action, entity, entity_id)
    select p_sender, 'share_profile', 'profile_share', id from ins
    returning 1
  )
  select count(*)::int into v_count from ins;
  return v_count;
end;
$$;

------------------------------------------------------------------------------------------------
-- Sending
------------------------------------------------------------------------------------------------

-- the signed-in person's own session: the owner, or a manager / admin for a primary profile's current version
create or replace function public.share_profile_versions(p_version_ids uuid[], p_recipients text[], p_message text) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid  uuid := auth.uid();
  v_role public.app_role;
  v_ids  uuid[];
  v_ok   int;
begin
  if v_uid is null then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  v_role := public.current_app_role();
  select array_agg(distinct x) into v_ids from unnest(p_version_ids) x where x is not null;
  if v_ids is null then
    raise exception 'Choose between 1 and 25 profiles' using errcode = '22023';
  end if;
  select count(*)::int into v_ok
  from public.profile_versions v join public.profiles p on p.id = v.profile_id
  where v.id = any (v_ids) and p.template = 'internal'
    and (p.owner_id = v_uid or (v_role in ('manager', 'admin') and p.is_primary and p.current_version_id = v.id));
  if v_ok <> cardinality(v_ids) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return public._create_shares(v_uid, v_ids, p_recipients, p_message);
end;
$$;

-- the server's call for leads and People Partners (service role only): it has checked the targets; the function re-checks the versions
create or replace function public.team_share_profile_versions(p_sender_email text, p_version_ids uuid[], p_recipients text[], p_message text) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_sender uuid;
  v_ids    uuid[];
  v_ok     int;
begin
  select id into v_sender from public.app_users where lower(email) = lower(btrim(coalesce(p_sender_email, '')));
  if v_sender is null then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select array_agg(distinct x) into v_ids from unnest(p_version_ids) x where x is not null;
  if v_ids is null then
    raise exception 'Choose between 1 and 25 profiles' using errcode = '22023';
  end if;
  select count(*)::int into v_ok
  from public.profile_versions v join public.profiles p on p.id = v.profile_id
  where v.id = any (v_ids) and p.template = 'internal' and p.is_primary and p.current_version_id = v.id;
  if v_ok <> cardinality(v_ids) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return public._create_shares(v_sender, v_ids, p_recipients, p_message);
end;
$$;

-- email -> the current version of that person's primary profile (service role only: a lead's or People Partner's send is resolved here)
create or replace function public.team_primary_version_ids(p_emails text[]) returns table (email text, version_id uuid)
language sql stable security definer set search_path = public, pg_temp as $$
  select lower(u.email), p.current_version_id
  from public.profiles p join public.app_users u on u.id = p.owner_id
  where p.is_primary and p.current_version_id is not null
    and cardinality(p_emails) <= 5000
    and lower(u.email) = any (select lower(btrim(e)) from unnest(p_emails) e);
$$;

create or replace function public.revoke_profile_share(p_share_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_n int;
begin
  update public.profile_shares set revoked_at = now()
  where id = p_share_id and sender_id = auth.uid() and revoked_at is null;
  get diagnostics v_n = row_count;
  if v_n = 0 then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  insert into public.audit_log (actor_id, action, entity, entity_id) values (auth.uid(), 'revoke_share', 'profile_share', p_share_id);
end;
$$;

------------------------------------------------------------------------------------------------
-- Receiving and looking
------------------------------------------------------------------------------------------------

create or replace function public.list_shares_with_me()
returns table (share_id uuid, version_id uuid, sender_name text, sender_email text, message text, shared_at timestamptz, viewed boolean,
               name text, job_title text, experience_summary text)
language sql stable security definer set search_path = public, pg_temp as $$
  select s.id, s.version_id, u.full_name, u.email, s.message, s.created_at, s.viewed_at is not null,
         v.name, v.job_title, v.experience_summary
  from public.profile_shares s
  join public.app_users u on u.id = s.sender_id
  join public.profile_versions v on v.id = s.version_id
  where s.revoked_at is null and s.recipient_email = public.current_user_email()
  order by s.created_at desc
  limit 500;
$$;

create or replace function public.list_shares_sent()
returns table (share_id uuid, version_id uuid, recipient_email text, message text, shared_at timestamptz, viewed_at timestamptz,
               revoked_at timestamptz, name text, job_title text)
language sql stable security definer set search_path = public, pg_temp as $$
  select s.id, s.version_id, s.recipient_email, s.message, s.created_at, s.viewed_at, s.revoked_at, v.name, v.job_title
  from public.profile_shares s
  join public.profile_versions v on v.id = s.version_id
  where s.sender_id = auth.uid()
  order by s.created_at desc
  limit 500;
$$;

-- the shared version in get_profile_version's shape plus the share's details; the first look marks it viewed (and is audited).
-- get_profile_version is security invoker: inside this function it runs as the function's owner, so it sees the version.
create or replace function public.get_shared_version(p_share_id uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  s      public.profile_shares;
  v      jsonb;
  v_name text;
  v_mail text;
begin
  select * into s from public.profile_shares
  where id = p_share_id and revoked_at is null and recipient_email = public.current_user_email();
  if not found then
    return null;
  end if;
  v := public.get_profile_version(s.version_id);
  if v is null then
    return null;
  end if;
  if s.viewed_at is null then
    update public.profile_shares set viewed_at = now() where id = s.id;
    insert into public.audit_log (actor_id, action, entity, entity_id) values (auth.uid(), 'view_shared_profile', 'profile_share', s.id);
  end if;
  select full_name, email into v_name, v_mail from public.app_users where id = s.sender_id;
  return v || jsonb_build_object('shareId', s.id, 'sharedBy', coalesce(nullif(v_name, ''), v_mail), 'sharedByEmail', v_mail,
                                 'message', s.message, 'sharedAt', s.created_at);
end;
$$;

create or replace function public.my_share_counts() returns table (received int, unread int)
language sql stable security definer set search_path = public, pg_temp as $$
  select count(*)::int, (count(*) filter (where viewed_at is null))::int
  from public.profile_shares
  where revoked_at is null and recipient_email = public.current_user_email();
$$;

-- the owner's email of a version shared with the caller (the PDF file name's IB code); null for anything else
create or replace function public.shared_version_owner_email(p_version_id uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select lower(u.email)
  from public.profile_shares s
  join public.profile_versions v on v.id = s.version_id
  join public.profiles p on p.id = v.profile_id
  join public.app_users u on u.id = p.owner_id
  where s.version_id = p_version_id and s.revoked_at is null and s.recipient_email = public.current_user_email()
  limit 1;
$$;

------------------------------------------------------------------------------------------------
-- Who may run what
------------------------------------------------------------------------------------------------
revoke all on function public._share_recipient_ok(text) from public, anon, authenticated, service_role;
revoke all on function public._create_shares(uuid, uuid[], text[], text) from public, anon, authenticated, service_role;

revoke all on function public.current_user_email() from public, anon;
revoke all on function public.share_profile_versions(uuid[], text[], text) from public, anon;
revoke all on function public.revoke_profile_share(uuid) from public, anon;
revoke all on function public.list_shares_with_me() from public, anon;
revoke all on function public.list_shares_sent() from public, anon;
revoke all on function public.get_shared_version(uuid) from public, anon;
revoke all on function public.my_share_counts() from public, anon;
revoke all on function public.shared_version_owner_email(uuid) from public, anon;
grant execute on function public.current_user_email() to authenticated;
grant execute on function public.share_profile_versions(uuid[], text[], text) to authenticated;
grant execute on function public.revoke_profile_share(uuid) to authenticated;
grant execute on function public.list_shares_with_me() to authenticated;
grant execute on function public.list_shares_sent() to authenticated;
grant execute on function public.get_shared_version(uuid) to authenticated;
grant execute on function public.my_share_counts() to authenticated;
grant execute on function public.shared_version_owner_email(uuid) to authenticated;

revoke all on function public.team_share_profile_versions(text, uuid[], text[], text) from public, anon, authenticated;
revoke all on function public.team_primary_version_ids(text[]) from public, anon, authenticated;
grant execute on function public.team_share_profile_versions(text, uuid[], text[], text) to service_role;
grant execute on function public.team_primary_version_ids(text[]) to service_role;

commit;
