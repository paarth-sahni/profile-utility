/**
 * Purpose: the Profile Hub team list (server component): the active employees from the Teams data, read at request time (nothing
 * stored): name, IB code, role, delivery unit, department, whether they have a primary profile here (by email), and View (opens
 * /profile/<ib_code>; disabled without a profile or an IB code). "My team" (default) is everyone under the signed-in person,
 * direct and indirect; "All team members" everyone. Filters (components/TeamFilterBar.tsx): delivery unit, department, role,
 * experience, technology and a search, applied as soon as they change, kept in the URL. Experience and technology come from each
 * person's primary profile (lib/db/teamProfiles.ts profileFacetsAmong, one read that also says who has a profile). The third scope,
 * "Shared with you", shows what people shared with the signed-in person instead (components/SharedList.tsx); if that read
 * fails those two filters are off and the page says so. A checkbox per person who has a profile lets several be picked
 * (components/TeamTable.tsx). The caller has checked canSeeTeamList.
 */
import Link from "next/link";
import SharedList from "@/components/SharedList";
import TeamFilterBar from "@/components/TeamFilterBar";
import TeamTable, { type TeamRow } from "@/components/TeamTable";
import { profileFacetsAmong } from "@/lib/db/teamProfiles";
import type { TeamAccess } from "@/lib/teamAccess";
import { facetsByEmail, filterTeam, roleOptions, teamHref, technologyOptions, unreadableExperienceCount, type TeamFilters } from "@/lib/teamList";
import { teams } from "@/lib/teamsClient";

// a safety ceiling on what is sent to the browser (the table pages them there); the Teams list is far smaller
const MAX_ROWS = 5000;

function Unavailable() {
  return (
    <p role="status" className="border border-brand-200 bg-brand-50 p-4 text-sm text-brand-700" data-team-list="unavailable">
      Team list unavailable. The team member data could not be read right now; please try again in a few minutes.
    </p>
  );
}

export default async function TeamList({
  user,
  access,
  filters,
  sharedView = "received",
  sharedUnread = 0,
}: {
  user: { id: string; email: string };
  access: TeamAccess;
  filters: TeamFilters;
  /** Which list "Shared with you" shows (?view=sent). */
  sharedView?: "received" | "sent";
  /** Shared profiles the person has not opened yet (a count on the "Shared with you" segment). */
  sharedUnread?: number;
}) {
  // "Shared with you": what other people shared, not the team (no Teams or profile reads at all)
  if (filters.scope === "shared") {
    return (
      <section aria-label="Shared with you" data-team-list="shared">
        <SharedList view={sharedView} unread={sharedUnread} />
      </section>
    );
  }
  const [people, units] = await Promise.all([filters.scope === "all" ? teams.all() : teams.team(user.email), teams.units()]);
  if (!people.ok || !units.ok) return <Unavailable />;
  // everyone in scope, not only those shown: the profile read gives the Technology choices and the Profile column too
  const facetList = await profileFacetsAmong(user, access, people.data.map((e) => e.email));
  const facets = facetList === null ? null : facetsByEmail(facetList);
  const shown = filterTeam(people.data, filters, facets);
  const rows: TeamRow[] = shown.slice(0, MAX_ROWS).map((e) => ({
    email: e.email,
    name: e.name,
    ibCode: e.ibCode,
    role: e.role,
    deliveryUnit: e.deliveryUnit,
    department: e.department,
    hasProfile: facets === null ? null : facets.has(e.email),
  }));
  const unreadable = facetList === null ? 0 : unreadableExperienceCount(facetList);

  const empty = (
    <div className="border border-dashed border-gray-300 bg-white px-6 py-12 text-center">
      <p className="text-lg font-medium text-ink-dark">{people.data.length === 0 && filters.scope === "mine" ? "No team members report to you yet" : "No one matches these filters"}</p>
      {filters.scope === "mine" && (
        <p className="mt-1 text-sm text-ink-light">
          <Link href={teamHref({ ...filters, scope: "all" })} className="font-medium text-brand-600 hover:underline">
            Show all team members
          </Link>
        </p>
      )}
    </div>
  );

  return (
    <section aria-labelledby="team-list-heading" data-team-list="ready">
      <h2 id="team-list-heading" className="sr-only">
        Team list
      </h2>
      <TeamFilterBar
        key={`${filters.scope}|${filters.deliveryUnit}|${filters.department}|${filters.experience}`}
        initial={filters}
        deliveryUnits={units.data.deliveryUnits}
        departments={units.data.departments}
        roles={roleOptions(people.data)}
        technologies={technologyOptions(facetList ?? [])}
        profileData={facets !== null}
      />

      <div className="mt-3" aria-live="polite">
        {facets === null && (
          <p role="status" className="mb-2 border-l-2 border-brand-500 bg-brand-50 px-3 py-1.5 text-xs text-brand-700" data-team-list-note="profile-data">
            Profile details unavailable: experience, technology and profile status are off.
          </p>
        )}
        {shown.length > 0 && (
          <p className="mb-2 text-xs text-ink-light">
            <span className="font-medium text-ink-dark">{shown.length.toLocaleString("en-IN")}</span> {shown.length === 1 ? "person" : "people"}
            {shown.length > MAX_ROWS ? ` · first ${MAX_ROWS.toLocaleString("en-IN")} shown` : ""}
            {unreadable > 0 ? ` · ${unreadable} with unreadable experience` : ""}
          </p>
        )}
        <TeamTable rows={rows} caption={filters.scope === "mine" ? "My team" : "All team members"} empty={empty} resetKey={teamHref(filters)} />
      </div>
    </section>
  );
}
