-- Purpose: checks how many PRIMARY profiles state an experience line that the Profile Hub's Experience filter can read, and lists
-- the lines it cannot (so they can be corrected before the filter is relied on). Read-only: it changes nothing. It prints counts
-- and the distinct lines as written, never a name or an email.
--
-- Run (local):  psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -X -f docs/experience-audit.sql
-- The patterns below mirror lib/experience.ts (parseExperienceYears); if one changes, change the other (lib/experience.test.ts has
-- the cases). In PostgreSQL's regular expressions \y is a word boundary.

\echo '== 1. Primary profiles by how the experience line reads =='
with lines as (
  select btrim(v.experience_summary) as line
  from public.profiles p
  join public.profile_versions v on v.id = p.current_version_id
  where p.is_primary
), classified as (
  select line,
    case
      when line = '' then 'empty'
      when line ~* '^fresher\y' then 'fresher (0 years)'
      when line ~* '^(<\s*|less than\s+)1\s*(years?|yrs?)\y' then 'under a year (0 years)'
      when line ~* '(\d+(\.\d+)?)(\s*[-–]\s*\d+(\.\d+)?)?\s*\+?\s*(years?|yrs?)\y' then
        case when (substring(line from '(\d+(\.\d+)?)(?:\s*[-–]\s*\d+(?:\.\d+)?)?\s*\+?\s*(?:years?|yrs?)\y'))::numeric > 60
             then 'UNREADABLE (more than 60 years)' else 'years stated' end
      when line ~* '^\d+\s*\+?\s*(months?|mos?)\y' then 'months only'
      else 'UNREADABLE (no number of years)'
    end as reading
  from lines
)
select reading, count(*) as profiles
from classified
group by reading
order by (reading like 'UNREADABLE%' or reading = 'empty') desc, reading;

\echo ''
\echo '== 2. The lines the filter cannot read (distinct, as written; fix these in the profiles) =='
select btrim(v.experience_summary) as experience_line, count(*) as profiles
from public.profiles p
join public.profile_versions v on v.id = p.current_version_id
where p.is_primary
  and btrim(v.experience_summary) !~* '^fresher\y'
  and btrim(v.experience_summary) !~* '^(<\s*|less than\s+)1\s*(years?|yrs?)\y'
  and btrim(v.experience_summary) !~* '(\d+(\.\d+)?)(\s*[-–]\s*\d+(\.\d+)?)?\s*\+?\s*(years?|yrs?)\y'
  and btrim(v.experience_summary) !~* '^\d+\s*\+?\s*(months?|mos?)\y'
group by 1
order by profiles desc, 1;

\echo ''
\echo '== 3. The most common lines overall (a quick sanity check of the spread) =='
select btrim(v.experience_summary) as experience_line, count(*) as profiles
from public.profiles p
join public.profile_versions v on v.id = p.current_version_id
where p.is_primary
group by 1
order by profiles desc, 1
limit 15;
