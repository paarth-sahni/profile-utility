/**
 * Purpose: which generator flow (internal or external) the header links belong to. The flow routes (/internal, /external and
 * their sub-pages) decide it from the address; pages that belong to neither (My Profiles, Profile Hub) keep the flow the person
 * was last in, remembered for this tab only (sessionStorage), so opening My Profiles from the external flow no longer turns
 * Generator, Instructions and the logo into internal links. Pure and tiny so it can be unit-tested (lib/navFlow.test.ts).
 */
import type { DraftStorage } from "./draftStorage";

export type Flow = "internal" | "external";

export const FLOW_KEY = "profile-flow:v1";

/** The flow a route belongs to, or null for a route that is in neither flow (/profiles, /manage, ...). */
export function flowOf(pathname: string): Flow | null {
  if (pathname === "/external" || pathname.startsWith("/external/")) return "external";
  if (pathname === "/internal" || pathname.startsWith("/internal/")) return "internal";
  return null;
}

/** The header's "home" for this route: its own flow, else the remembered one, else internal. */
export function flowHome(pathname: string, remembered: Flow | null): "/internal" | "/external" {
  return `/${flowOf(pathname) ?? remembered ?? "internal"}`;
}

/** The remembered flow, or null (nothing stored, an unexpected value, or storage unavailable). */
export function readFlow(storage: DraftStorage | null): Flow | null {
  try {
    const v = storage?.getItem(FLOW_KEY);
    return v === "internal" || v === "external" ? v : null;
  } catch {
    return null;
  }
}

/** Remembers the flow for this tab; ignored when storage is unavailable or full. */
export function writeFlow(storage: DraftStorage | null, flow: Flow): void {
  try {
    storage?.setItem(FLOW_KEY, flow);
  } catch {
    // the header then falls back to internal on pages outside the flows
  }
}
