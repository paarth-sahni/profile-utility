/**
 * Purpose: the one layout of every page that shows a saved profile (My Profiles, the Profile Hub, the /profile/<IB code> link): no
 * title band, so the document starts at the top of the page. "← Back" sits at the top left; a rail on the left holds the name
 * of the person whose profile it is (with role and details) and stays in view while the document scrolls; the actions
 * (Download PDF, Open in Google Docs) are a column to the right of the document, held to the bottom of the window
 * (components/ProfileDock.tsx). The page uses the full width (a little in from the edges) rather than a narrow centred column,
 * so there is room for all three. On a narrow screen the rail comes above the document and the actions are a bottom bar.
 *
 * panel="right" (My Profiles, /profiles/<id>): the document is the main, wider column on the LEFT and everything else is one
 * panel on the right that stays in view: the name card, the rail (Open in editor, Delete profile), the history (the version
 * history) and, last, the actions (Download PDF), which are always visible at the panel's end. On a phone it stacks as: back
 * link, name card and rail, document, history, then the actions as the bottom bar.
 */
import Link from "next/link";
import type { ReactNode } from "react";
import ProfileDock from "@/components/ProfileDock";

export default function ProfileViewLayout({
  backHref,
  backLabel,
  name,
  role,
  facts = [],
  badges,
  rail,
  actions,
  panel = "left",
  history,
  children,
}: {
  backHref: string;
  backLabel: string;
  /** The person whose profile this is. */
  name: string;
  role?: string;
  /** Short lines under the name: the profile kind, the owner, the IB code. */
  facts?: string[];
  /** Small status items at the top of the name card (the Primary badge, or "Mark as primary" in the same place). */
  badges?: ReactNode;
  /** More in the rail below the name card: a button, the version history. */
  rail?: ReactNode;
  /** The dock's buttons; leave out when there is nothing to export. */
  actions?: ReactNode;
  /** Which side the name card and the rail go: "left" (a rail, the actions in their own column) or "right" (one panel, see above). */
  panel?: "left" | "right";
  /** panel="right" only: shown in the panel under the rail, and on a phone after the document. */
  history?: ReactNode;
  children: ReactNode;
}) {
  const nameCard = (
    <div className="border border-gray-200 bg-white p-5 shadow-sm">
      {/* the Primary badge and "Mark as primary" sit in the same place: the top of the card */}
      {badges && <div className="mb-3 flex min-h-8 flex-wrap items-center gap-2">{badges}</div>}
      <h1 className="break-words text-xl font-medium leading-snug text-ink-dark" data-profile-name>
        {name}
      </h1>
      {role && <p className="mt-1 break-words text-sm text-ink">{role}</p>}
      {facts.map((fact) => (
        <p key={fact} className="mt-1.5 break-words text-xs text-ink-light">
          {fact}
        </p>
      ))}
    </div>
  );
  const backLink = (extra: string) => (
    <Link href={backHref} className={`inline-flex items-center gap-1 text-sm font-medium text-brand-600 hover:underline md:col-span-full ${extra}`}>
      <span aria-hidden>←</span> {backLabel}
    </Link>
  );

  if (panel === "right") {
    // Below md the page is a flex column and the panel's wrappers vanish (display: contents), so its parts are items of the page
    // and `order` can put the document between the rail and the history. From md the page is a grid: the back link across the
    // top, then the document (left) and the panel (right), which holds below the header while the document scrolls; its upper
    // part scrolls on its own when it is taller than the window, so the actions at its end stay visible.
    return (
      <main
        className="page-container flex flex-col pb-8 pt-4 text-ink md:grid md:grid-cols-[minmax(0,1fr)_15rem] md:gap-x-8 md:gap-y-4 lg:grid-cols-[minmax(0,1fr)_17rem] xl:grid-cols-[minmax(0,1fr)_19rem]"
        data-profile-view
        data-panel="right"
      >
        {backLink("self-start")}

        <div data-profile-panel className="contents md:sticky md:top-20 md:col-start-2 md:row-start-2 md:flex md:max-h-[calc(100vh-6rem)] md:flex-col md:self-start">
          <div className="contents md:block md:min-h-0 md:overflow-y-auto">
            <aside aria-label="Whose profile this is" className="order-1 mt-4 md:mt-0" data-profile-rail>
              {nameCard}
              {rail && <div className="mt-4">{rail}</div>}
            </aside>
            {history && <div className="order-3 mt-8 md:mt-5">{history}</div>}
          </div>
          {actions && (
            <ProfileDock inPanel className="order-4">
              {actions}
            </ProfileDock>
          )}
        </div>

        <div className="order-2 mt-6 min-w-0 md:col-start-1 md:row-start-2 md:mt-0">{children}</div>
      </main>
    );
  }

  // from md the page itself is the grid: the back link and the name card across the top, then the document with the actions to its
  // right; from lg the name card moves to the left of the document (a sticky rail). Below md everything stacks and the actions bar
  // is a direct child of the page, which is what lets it hold to the bottom of the window.
  const columns = actions
    ? "md:grid-cols-[minmax(0,1fr)_11rem] lg:grid-cols-[14rem_minmax(0,1fr)_11rem] xl:grid-cols-[17rem_minmax(0,1fr)_13rem]"
    : "md:grid-cols-1 lg:grid-cols-[14rem_minmax(0,1fr)] xl:grid-cols-[17rem_minmax(0,1fr)]";
  return (
    <main className={`page-container pb-8 pt-4 text-ink md:grid md:gap-x-6 md:gap-y-4 ${columns}`} data-profile-view>
      {backLink("justify-self-start")}

      <aside aria-label="Whose profile this is" className="mt-4 md:col-span-full md:mt-0 lg:sticky lg:top-20 lg:col-span-1 lg:max-h-[calc(100vh-6rem)] lg:self-start lg:overflow-y-auto" data-profile-rail>
        {nameCard}
        {rail && <div className="mt-4">{rail}</div>}
      </aside>

      <div className="mt-6 min-w-0 md:mt-0">{children}</div>

      {actions && <ProfileDock>{actions}</ProfileDock>}
    </main>
  );
}
