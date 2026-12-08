/**
 * Purpose: the My team / All / Shared with you switch of the Profile Hub, shown in the page header level with the title
 * (components/PageHero.tsx `action`). Plain links (server-rendered), so it needs no script: each keeps the filters already chosen and
 * changes only the scope (lib/teamList.ts teamHref). "Shared with you" carries a count of what has not been opened yet.
 */
import Link from "next/link";
import { teamHref, type TeamFilters, type TeamScope } from "@/lib/teamList";

const LABELS: Record<TeamScope, string> = { mine: "My team", all: "All", shared: "Shared with you" };

export default function ScopeSwitch({ filters, sharedUnread = 0 }: { filters: TeamFilters; sharedUnread?: number }) {
  return (
    <nav aria-label="Show" className="flex gap-0.5 border border-gray-300 bg-ink-dark/5 p-0.5" data-scope-switch>
      {(["mine", "all", "shared"] as const).map((scope) => {
        const on = filters.scope === scope;
        return (
          <Link
            key={scope}
            href={teamHref({ ...filters, scope })}
            aria-current={on ? "page" : undefined}
            data-scope={scope}
            className={`inline-flex h-7 items-center gap-1.5 border px-3 text-[13px] font-medium ${on ? "border-gray-300 bg-white text-ink-dark shadow-sm" : "border-transparent text-ink-light hover:text-ink"}`}
          >
            {LABELS[scope]}
            {scope === "shared" && sharedUnread > 0 && (
              <span className="bg-brand-500 px-1.5 text-[11px] font-semibold leading-4 text-white" aria-label={`${sharedUnread} new`}>
                {sharedUnread}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
