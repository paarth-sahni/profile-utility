/**
 * Purpose: the one layout of every page that shows a saved profile (My Profiles /profiles/<id>, the Profile Hub /manage/<id>, the
 * /profile/<IB code> link): no title band. "← Back" at the top left; the document is the main, wider column on the LEFT; everything
 * else is one panel on the RIGHT that stays in view while the document scrolls: the name card (with its badges), the rail (e.g.
 * Open in editor, Delete profile), the history (the version history) and, last, the actions (Download PDF, Open in Google Docs),
 * which stay visible at the panel's end (components/ProfileDock.tsx). On a phone it stacks as: back link, name card and rail,
 * document, history, then the actions as a bar held to the bottom of the window.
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
  cardAction,
  rail,
  actions,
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
  /** A small button at the right end of the name card's top row (the badges' row), e.g. Delete on your own profile. */
  cardAction?: ReactNode;
  /** More in the panel below the name card: buttons such as Open in editor and Delete profile. */
  rail?: ReactNode;
  /** The buttons at the end of the panel (Download PDF, ...); leave out when there is nothing to export. */
  actions?: ReactNode;
  /** Shown in the panel under the rail, and on a phone after the document. */
  history?: ReactNode;
  children: ReactNode;
}) {
  // Below md the page is a flex column and the panel's wrappers vanish (display: contents), so its parts are items of the page and
  // `order` can put the document between the rail and the history. From md the page is a grid: the back link across the top, then
  // the document (left) and the panel (right), which holds below the header while the document scrolls; the panel's upper part
  // scrolls on its own when it is taller than the window, so the actions at its end stay visible.
  return (
    <main
      className="page-container flex flex-col pb-8 pt-4 text-ink md:grid md:grid-cols-[minmax(0,1fr)_15rem] md:gap-x-8 md:gap-y-4 lg:grid-cols-[minmax(0,1fr)_17rem] xl:grid-cols-[minmax(0,1fr)_19rem]"
      data-profile-view
    >
      <Link href={backHref} className="inline-flex items-center gap-1 self-start text-sm font-medium text-brand-600 hover:underline md:col-span-full">
        <span aria-hidden>←</span> {backLabel}
      </Link>

      <div data-profile-panel className="contents md:sticky md:top-20 md:col-start-2 md:row-start-2 md:flex md:max-h-[calc(100vh-6rem)] md:flex-col md:self-start">
        <div className="contents md:block md:min-h-0 md:overflow-y-auto">
          <aside aria-label="Whose profile this is" className="order-1 mt-4 md:mt-0" data-profile-rail>
            <div className="border border-gray-200 bg-white p-5 shadow-sm">
              {/* the Primary badge and "Mark as primary" sit in the same place: the top of the card; cardAction at that row's right end */}
              {(badges || cardAction) && (
                <div className="mb-3 flex min-h-8 items-start justify-between gap-2">
                  <div className="flex min-h-8 flex-wrap items-center gap-2">{badges}</div>
                  {cardAction && <div className="flex min-h-8 shrink-0 items-center">{cardAction}</div>}
                </div>
              )}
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
            {rail && <div className="mt-4">{rail}</div>}
          </aside>
          {history && <div className="order-3 mt-8 md:mt-5">{history}</div>}
        </div>
        {actions && <ProfileDock className="order-4">{actions}</ProfileDock>}
      </div>

      <div className="order-2 mt-6 min-w-0 md:col-start-1 md:row-start-2 md:mt-0">{children}</div>
    </main>
  );
}
