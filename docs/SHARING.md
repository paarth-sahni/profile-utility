# Sharing profiles inside the app

Resumes can be shared between people **inside the app only**. Nothing is emailed and there is no link that works without signing in.
A share hands ONE saved version (an unchangeable snapshot) to ONE email address; the recipient finds it under **Profile Hub ->
Shared with you**, with a count on the Profile Hub link in the header, and can read it and download the PDF.

## Who can do what

| Who | Shares | How |
|---|---|---|
| Everyone | their own profiles (any version) | **Share** on My Profiles (a card) and on the profile page (the whole profile, or one version) |
| Manager, admin | any person's primary profile (its current version) | tick people in the Profile Hub team list, **Share in app** |
| Lead (someone with reportees in Teams) | the primary profiles of people in their team | the same, in their team list |
| People Partner (HR) | any employee's primary profile | the same, from "All" |

Recipients: any employee, found by name, email or IB code (Teams data); stored by email, so it is waiting for them when they first sign
in. Company addresses only. Up to 25 profiles x 25 recipients per send, a message of up to 500 characters. The sender can **Revoke** any
share (Shared with you -> Sent). Every send, revoke and first look is written to `audit_log`.

## Running it on a database

The app talks to the Supabase project named in `.env.local` (the hosted one; Docker is a separate copy). Run these in the Supabase **SQL Editor**
of that project, **in this order, each as its own run** (a new enum value cannot be used in the transaction that adds it):

1. `supabase/migrations/20261208120000_people_partner_role.sql` (the People Partner role; nothing else in it)
2. `supabase/migrations/20261208120100_user_activity.sql` (`last_login_at`, `last_updated_at` on users)
3. `supabase/migrations/20261208120200_profile_shares.sql` (the sharing table and functions)

Leads and People Partners also need the earlier lead reads (`20261122120000_lead_profile_reads.sql`) and
`20261207120000_profile_facets.sql` on that project. All of them only add things and can be run again safely. Until they are run,
the app keeps working: sign-in is unaffected and "Shared with you" says sharing is not available yet.

## Giving someone the People Partner role

```sql
update public.app_users set role = 'people_partner' where email = 'someone@infobeans.com';
```

(The person must have signed in once so their row exists.) A People Partner sees the team list and any primary profile and can share
them; the rest of their view (search tab, permission settings) comes with the role-based views.

## last_login_at and last_updated_at

On every `app_users` row. `last_login_at` is set at each sign-in (the Google return, `app/auth/callback/route.ts`);
`last_updated_at` whenever the person saves a profile. Existing people are filled once from what is already known. Nobody can write them through
the API: only the database functions do. They are not shown anywhere in the app yet.

## How it is built

- Tables and functions: `20261208120200_profile_shares.sql`. Recipients get no read access to profile tables: `get_shared_version()` hands
  out exactly the shared version after checking the signed-in person's email. All writes go through functions.
- Who may send what is decided on the server (`lib/shareAccess.ts`, carried out by `lib/shareSend.ts`) and checked again by the database.
  Managers and admins and owners use their own session (`share_profile_versions`); leads and People Partners go through the server-checked
  service function (`team_share_profile_versions`, `lib/sync/adminClient.ts`).
- API: `POST /api/shares`, `POST /api/shares/[id]/revoke`, `GET /api/people?q=`. Pages: `/shared/[id]`, the Hub's "Shared with you".
- Tests: `lib/shares*.test.ts`, `lib/peopleSearch.test.ts`, `supabase/tests/rls.test.ts` (access rules), `supabase/tests/db.test.ts` (data layer).
