-- Purpose: adds the People Partner (HR) role to app_role. Nothing else is in this file on purpose: a new enum value cannot be USED in
-- the transaction that adds it, so everything that mentions 'people_partner' lives in later migrations. Run this one on its own first.
--
-- What the role does for now (the rest comes with the role-based views): the Profile Hub team list and any primary profile, through the
-- same server-checked reads a lead uses (lib/teamAccess.ts decides; no Row Level Security policy is changed), and sending profiles
-- in the app (supabase/migrations/20261208120200_profile_shares.sql, team_share_profile_versions). To give someone the role (an admin,
-- or the database owner):  update public.app_users set role = 'people_partner' where email = 'someone@infobeans.com';
--
-- ADDITIVE ONLY: one new enum value; nothing else changes. Re-runnable.

alter type public.app_role add value if not exists 'people_partner';
