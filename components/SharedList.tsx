/**
 * Purpose: the Profile Hub's "Shared with you" view (server component): what other people shared with me (Received) and what I
 * shared (Sent), switched with two small links (?view=sent), newest first. Dates are formatted here, on the server, so the page
 * and the browser agree. If sharing is not set up on this database yet (the sharing migration was not run), it says so instead of
 * failing. Tables: components/SharedTable.tsx.
 */
import Link from "next/link";
import { ReceivedTable, SentTable, type ReceivedRow, type SentRow } from "@/components/SharedTable";
import { listSharesSent, listSharesWithMe, SharingUnavailableError } from "@/lib/db/shares";

const fmt = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

const baseHref = (view: "received" | "sent") => `/manage?tab=team&scope=shared${view === "sent" ? "&view=sent" : ""}`;

function Empty({ title, text }: { title: string; text: string }) {
  return (
    <div className="border border-dashed border-gray-300 bg-white px-6 py-12 text-center" data-shared-empty>
      <p className="text-lg font-medium text-ink-dark">{title}</p>
      <p className="mx-auto mt-1 max-w-md text-sm text-ink-light">{text}</p>
    </div>
  );
}

export default async function SharedList({ view, unread }: { view: "received" | "sent"; unread: number }) {
  let body: React.ReactNode;
  try {
    if (view === "sent") {
      const rows: SentRow[] = (await listSharesSent()).map((s) => ({
        shareId: s.shareId,
        name: s.name,
        jobTitle: s.jobTitle,
        recipientEmail: s.recipientEmail,
        message: s.message,
        sharedLabel: fmt(s.sharedAt),
        status: s.revokedAt ? "Revoked" : s.viewedAt ? "Opened" : "Not opened",
      }));
      body = rows.length === 0 ? <Empty title="You haven't shared anything yet" text="Tick profiles in the team list and choose Share in app, or use Share on one of your own profiles." /> : <SentTable rows={rows} />;
    } else {
      const rows: ReceivedRow[] = (await listSharesWithMe()).map((s) => ({
        shareId: s.shareId,
        name: s.name,
        jobTitle: s.jobTitle,
        experience: s.experienceSummary,
        senderName: s.senderName,
        message: s.message,
        sharedLabel: fmt(s.sharedAt),
        viewed: s.viewed,
      }));
      body = rows.length === 0 ? <Empty title="Nothing has been shared with you yet" text="When someone shares a profile with you it appears here." /> : <ReceivedTable rows={rows} />;
    }
  } catch (e) {
    body =
      e instanceof SharingUnavailableError ? (
        <Empty title="Sharing isn't available yet" text="Sharing has not been set up on this system. Please try again later." />
      ) : (
        <Empty title="We could not load this list" text="Please try again in a few minutes." />
      );
  }

  const tab = (id: "received" | "sent", label: string, badge?: number) => (
    <Link
      href={baseHref(id)}
      aria-current={view === id ? "page" : undefined}
      className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-1.5 text-sm font-medium ${view === id ? "border-brand-500 text-ink-dark" : "border-transparent text-ink-light hover:text-ink"}`}
    >
      {label}
      {badge ? <span className="bg-brand-500 px-1.5 text-[11px] font-semibold leading-4 text-white">{badge}</span> : null}
    </Link>
  );

  return (
    <section aria-label="Shared with you" data-shared-list={view}>
      <nav aria-label="Shared profiles" className="mb-3 flex gap-1 border-b border-gray-200">
        {tab("received", "Received", unread)}
        {tab("sent", "Sent")}
      </nav>
      {body}
    </section>
  );
}
