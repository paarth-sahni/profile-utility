"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import MobileMenu, { isActiveLink, type NavLink } from "@/components/MobileMenu";
import ProfileGeneratorMark from "@/components/ProfileGeneratorMark";
import UserMenu, { type NavUser } from "@/components/UserMenu";
import { getSessionStorage } from "@/lib/draftStorage";
import { flowHome, flowOf, readFlow, writeFlow, type Flow } from "@/lib/navFlow";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export default function SiteNav({ user }: { user?: NavUser | null }) {
  const pathname = usePathname();
  const onLogin = pathname === "/login";
  // The flow last visited in this tab. Read after mount (the first render is the same on the server and in the browser).
  const [remembered, setRemembered] = useState<Flow | null>(null);
  useEffect(() => {
    const storage = getSessionStorage();
    const here = flowOf(pathname);
    if (here) writeFlow(storage, here);
    else setRemembered(readFlow(storage));
  }, [pathname]);

  // Resolve the "home" for whichever route is currently browsing. A flow route links to its own flow (the other is reachable
  // only by knowing its URL); pages outside the flows (My Profiles, Profile Hub) keep the flow the person came from.
  const home = flowHome(pathname, remembered);
  // Profile Hub (/manage) is shown to managers, admins and leads (people with reportees in the Teams data: `hub`, decided on the
  // server), first in their header; the server refuses everyone else as well. Profile Hub | Generator | My Profiles | Instructions.
  const canManage = user?.role === "manager" || user?.role === "admin" || user?.hub === true;
  // the client-name registry page is for administrators only (the page, the routes and the database refuse everyone else)
  const canAdminister = user?.role === "admin";
  const LINKS: NavLink[] = canManage
    ? [
        { href: "/manage", label: "Profile Hub", badge: user?.unreadShares },
        { href: home, label: "Generator" },
        { href: "/profiles", label: "My Profiles" },
        { href: `${home}/instructions`, label: "Instructions" },
        ...(canAdminister ? [{ href: "/admin/compliance", label: "Registry" }] : []),
      ]
    : [
        { href: home, label: "Generator" },
        { href: `${home}/instructions`, label: "Instructions" },
        { href: "/profiles", label: "My Profiles" },
      ];

  return (
    <header className="sticky top-0 z-30 border-b border-gray-200 bg-white/90 backdrop-blur">
      {/* Phones: menu button (opens a left sidebar), app title, profile icon. Nothing else. */}
      <div className="page-container flex items-center gap-2 py-2.5 md:hidden">
        {onLogin ? (
          <Link href={home} className="mx-auto flex items-center py-1">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`${BASE}/img/logo.png`} alt="InfoBeans" width={240} height={76} className="h-9 w-auto" />
          </Link>
        ) : (
          <>
            <MobileMenu links={LINKS} />
            <Link href={home} className="flex min-w-0 flex-1 items-center gap-2">
              <ProfileGeneratorMark className="h-8 w-8 shrink-0" />
              <span className="truncate text-base font-medium text-ink">
                <span className="text-brand-500">Profile Generator</span>
              </span>
            </Link>
            {user && <UserMenu user={user} />}
          </>
        )}
      </div>

      {/* Larger screens: logo, links and profile menu in one row. */}
      <nav className="page-container hidden items-center justify-between py-3 md:flex">
        {/* logo.png has transparent space left of the artwork (153 of its 1000 px width, height 319): pulled left by that much so
            the visible logo starts at the page container's edge, like the content and the footer */}
        <Link href={home} className="ml-[calc(-3rem*153/319)] flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`${BASE}/img/logo.png`} alt="InfoBeans" width={240} height={76} className="h-12 w-auto" />
        </Link>
        <div className="flex items-center gap-1">
          {!onLogin &&
            LINKS.map((link) => {
              if (link.external) {
                return (
                  <a
                    key={link.href}
                    href={link.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="relative px-3 py-1.5 text-sm font-medium text-ink-light transition-colors hover:text-ink"
                  >
                    {link.label}
                  </a>
                );
              }
              const active = isActiveLink(pathname, link.href);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`relative px-3 py-1.5 text-sm font-medium transition-colors ${
                    active ? "text-brand-500" : "text-ink-light hover:text-ink"
                  }`}
                >
                  {link.label}
                  {link.badge ? <span className="ml-1.5 bg-brand-500 px-1.5 text-[11px] font-semibold leading-4 text-white" aria-label={`${link.badge} new`} data-nav-badge>{link.badge}</span> : null}
                  {active && <span className="absolute inset-x-3 -bottom-[13px] h-0.5 bg-brand-500" />}
                </Link>
              );
            })}
          {user && !onLogin && (
            <div className="ml-3 border-l border-hairline pl-3">
              <UserMenu user={user} />
            </div>
          )}
        </div>
      </nav>
    </header>
  );
}
