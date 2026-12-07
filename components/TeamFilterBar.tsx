"use client";

/**
 * Purpose: the toolbar of the Profile Hub team list, one compact row that wraps on narrow screens: the "My team / All team
 * members" switch, a short search (name, IB code, role, job title, technology) and the five filters as chips (Delivery unit,
 * Department, Role, Experience, Technology: components/FilterPill.tsx; a chip shows its value once set and clears with its ×).
 * Nothing to submit: a pick applies at once, typing in the search box after a short pause. Experience and Technology come from
 * people's primary profiles: when those could not be read their chips are disabled. The filters live in the URL (?scope=, ?du=,
 * ?dept=, ?role=, ?exp=, ?tech=, ?q=), so the page can be bookmarked or shared, and the list itself is still rendered on the server
 * (components/TeamList.tsx). The parent gives this component a `key` built from scope and the chip values, so a change made
 * elsewhere on the page (the "Show all team members" link) resets the toolbar to match the URL, while typing never remounts it.
 */
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import FilterPill, { type PillOption } from "@/components/FilterPill";
import { EXPERIENCE_BUCKETS } from "@/lib/experience";
import { teamHref, type TeamFilters } from "@/lib/teamList";

const SEARCH_PAUSE_MS = 300;

type Props = {
  initial: TeamFilters;
  deliveryUnits: string[];
  departments: string[];
  roles: string[];
  technologies: string[];
  /** False when the profile data could not be read: Experience and Technology are then disabled. */
  profileData: boolean;
};

const plain = (list: string[]): PillOption[] => list.map((v) => ({ value: v, label: v }));
const EXPERIENCE: PillOption[] = EXPERIENCE_BUCKETS.map((b) => ({ value: b.id, label: b.label, hint: b.hint }));

export default function TeamFilterBar({ initial, deliveryUnits, departments, roles, technologies, profileData }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [filters, setFilters] = useState<TeamFilters>(initial);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const apply = (next: TeamFilters) => {
    setFilters(next);
    startTransition(() => router.replace(teamHref(next), { scroll: false }));
  };
  const change = (patch: Partial<TeamFilters>) => {
    if (timer.current) clearTimeout(timer.current);
    apply({ ...filters, ...patch });
  };
  const typeSearch = (q: string) => {
    const next = { ...filters, q };
    setFilters(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => apply(next), SEARCH_PAUSE_MS);
  };
  const hasFilters = [filters.deliveryUnit, filters.department, filters.role, filters.experience, filters.technology, filters.q].some((v) => v !== "");
  const unavailable = profileData ? undefined : "Profile details unavailable";

  return (
    <div className={`border border-gray-200 bg-white p-2.5 shadow-sm ${pending ? "opacity-70" : ""}`} data-team-filters aria-busy={pending}>
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Show" className="flex">
          {(["mine", "all"] as const).map((scope) => {
            const on = filters.scope === scope;
            return (
              <button
                key={scope}
                type="button"
                aria-pressed={on}
                onClick={() => change({ scope })}
                className={`h-8 border px-3 text-sm font-medium first:border-r-0 ${on ? "border-brand-500 bg-brand-500 text-white" : "border-gray-300 bg-white text-ink hover:bg-gray-50"}`}
              >
                {scope === "mine" ? "My team" : "All"}
              </button>
            );
          })}
        </div>
        <div className="relative w-full sm:w-60">
          <svg viewBox="0 0 16 16" className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" aria-hidden="true">
            <circle cx="7" cy="7" r="4.5" stroke="currentColor" strokeWidth="1.5" fill="none" />
            <path d="M10.5 10.5L14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          <input
            id="team-q"
            type="search"
            aria-label="Search the team"
            maxLength={100}
            value={filters.q}
            onChange={(e) => typeSearch(e.target.value)}
            placeholder="Name, IB code, role…"
            className="h-8 w-full border border-gray-300 bg-white pl-8 pr-2 text-sm text-ink-dark focus:border-focus focus:outline-none focus:ring-1 focus:ring-focus"
          />
        </div>
        <span className="mx-1 hidden h-5 w-px bg-gray-200 lg:block" aria-hidden="true" />
        <FilterPill label="Delivery unit" anyLabel="Any delivery unit" value={filters.deliveryUnit} options={plain(deliveryUnits)} onChange={(deliveryUnit) => change({ deliveryUnit })} searchable={deliveryUnits.length > 8} />
        <FilterPill label="Department" anyLabel="Any department" value={filters.department} options={plain(departments)} onChange={(department) => change({ department })} searchable={departments.length > 8} />
        <FilterPill label="Role" anyLabel="Any role" value={filters.role} options={plain(roles)} onChange={(role) => change({ role })} searchable allowTyped searchPlaceholder="Search or type a role" />
        <FilterPill label="Experience" anyLabel="Any experience" value={filters.experience} options={EXPERIENCE} onChange={(experience) => change({ experience })} disabled={!profileData} title={unavailable} />
        <FilterPill
          label="Technology"
          anyLabel="Any technology"
          value={filters.technology}
          options={plain(technologies)}
          onChange={(technology) => change({ technology })}
          searchable
          allowTyped
          searchPlaceholder="Search or type a technology"
          disabled={!profileData}
          title={unavailable}
        />
        {hasFilters && (
          <button type="button" onClick={() => change({ deliveryUnit: "", department: "", role: "", experience: "", technology: "", q: "" })} className="px-1 text-sm font-medium text-brand-600 hover:underline">
            Clear all
          </button>
        )}
      </div>
    </div>
  );
}
