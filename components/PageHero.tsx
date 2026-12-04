/**
 * Purpose: the page title band shared by My Profiles, Manage and their detail pages. Same look as the generator's
 * hero (cream band, centred title and subtext) with the InfoBeans heading weight: Lexend Medium, never bold.
 * `action` (e.g. a button) sits level with the title at the right on wider screens and under it on phones;
 * `align="left"` puts the title at the page container's left edge instead of the centre;
 * `compact` trims the vertical space for pages that want their content close to the heading and draws a thin line
 * under the band to separate it from the content; its subtitle stays on one line on wider screens.
 */
import type { ReactNode } from "react";

export default function PageHero({
  title,
  subtitle,
  action,
  compact = false,
  align = "center",
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  compact?: boolean;
  /** "left": the title starts at the page container's left edge (My Profiles); the default centres it. */
  align?: "center" | "left";
}) {
  return (
    <section className={`bg-cream ${compact ? "border-b border-hairline" : ""}`}>
      <div className={`page-container relative ${align === "left" ? "text-left" : "text-center"} ${compact ? "py-6" : "py-12"}`}>
        <h1 className="text-3xl font-medium tracking-tight text-ink-dark sm:text-4xl">{title}</h1>
        {subtitle && (
          <p className={`${align === "left" ? "" : "mx-auto"} mt-3 text-sm text-ink-light sm:text-base ${compact ? "max-w-none sm:whitespace-nowrap" : "max-w-xl"}`}>{subtitle}</p>
        )}
        {action && <div className={`mt-4 flex sm:absolute sm:right-[var(--page-gutter)] sm:top-1/2 sm:mt-0 sm:-translate-y-1/2 ${align === "left" ? "justify-start" : "justify-center"}`}>{action}</div>}
      </div>
    </section>
  );
}
