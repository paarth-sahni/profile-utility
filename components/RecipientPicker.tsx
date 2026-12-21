"use client";

/**
 * Purpose: chooses who to share with: a search box over the Teams employees (GET /api/people, name / email / IB code) with a short
 * list of matches to pick from, and the people already chosen as removable chips. A full email address can also be typed and added
 * with Enter (the server accepts only company addresses). Picked people are reported as email addresses through `onChange`, in
 * the order they were added, at most `max`. Keyboard: ArrowDown / ArrowUp move through the matches, Enter picks, Backspace in an
 * empty box removes the last chip. Focus uses the app's one blue indicator.
 */
import { useEffect, useId, useRef, useState } from "react";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const PAUSE_MS = 250;
const EMAIL = /^[^@\s]{1,64}@[^@\s]{1,190}$/;

type Person = { name: string; email: string; ibCode: string | null; role: string | null };
export type Chosen = { email: string; name: string };

export default function RecipientPicker({ value, onChange, max }: { value: Chosen[]; onChange: (next: Chosen[]) => void; max: number }) {
  const listId = useId();
  const [text, setText] = useState("");
  const [hits, setHits] = useState<Person[]>([]);
  const [active, setActive] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(0);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const chosen = new Set(value.map((v) => v.email.toLowerCase()));
  const open = text.trim().length >= 2;
  const visible = hits.filter((h) => !chosen.has(h.email.toLowerCase()));

  const search = (q: string) => {
    if (timer.current) clearTimeout(timer.current);
    if (q.trim().length < 2) {
      setHits([]);
      return;
    }
    timer.current = setTimeout(async () => {
      const mine = ++latest.current;
      try {
        const res = await fetch(`${BASE}/api/people?q=${encodeURIComponent(q.trim())}`);
        const json = (await res.json().catch(() => null)) as { people?: Person[]; error?: { message?: string } } | null;
        if (mine !== latest.current) return; // a newer search is on its way
        if (!res.ok) {
          setHits([]);
          setNote(json?.error?.message ?? "The team list could not be searched right now.");
          return;
        }
        setNote(null);
        setHits(json?.people ?? []);
        setActive(0);
      } catch {
        if (mine === latest.current) setNote("The team list could not be searched right now.");
      }
    }, PAUSE_MS);
  };

  const add = (c: Chosen) => {
    if (chosen.has(c.email.toLowerCase())) return;
    if (value.length >= max) {
      setNote(`You can share with up to ${max} people at a time.`);
      return;
    }
    setNote(null);
    onChange([...value, c]);
    setText("");
    setHits([]);
  };

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (visible.length === 0) return;
      e.preventDefault();
      setActive((i) => (i + (e.key === "ArrowDown" ? 1 : -1) + visible.length) % visible.length);
    } else if (e.key === "Enter") {
      e.preventDefault(); // never submits the dialog's form by accident
      const typed = text.trim().toLowerCase();
      if (visible[active]) add({ email: visible[active].email, name: visible[active].name });
      else if (EMAIL.test(typed)) add({ email: typed, name: typed });
    } else if (e.key === "Backspace" && text === "" && value.length > 0) {
      onChange(value.slice(0, -1));
    }
  };

  return (
    <div>
      {value.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-1.5" aria-label="Chosen recipients">
          {value.map((c) => (
            <li key={c.email} className="inline-flex items-center gap-1 border border-brand-200 bg-brand-50 py-1 pl-2 pr-1 text-sm text-ink-dark" data-recipient={c.email}>
              <span className="max-w-[14rem] truncate" title={c.email}>
                {c.name}
              </span>
              <button type="button" aria-label={`Remove ${c.name}`} onClick={() => onChange(value.filter((v) => v.email !== c.email))} className="px-1 text-ink-light hover:text-brand-700">
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="relative">
        <input
          type="text"
          role="combobox"
          aria-expanded={open && visible.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && visible[active] ? `${listId}-${active}` : undefined}
          aria-label="Search people to share with"
          autoComplete="off"
          maxLength={100}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            search(e.target.value);
          }}
          onKeyDown={onKey}
          placeholder="Search by name, email or IB code"
          className="h-9 w-full border border-gray-300 bg-white px-3 text-sm text-ink-dark focus:border-focus focus:outline-none focus:ring-1 focus:ring-focus"
          data-recipient-search
        />
        {open && visible.length > 0 && (
          <ul id={listId} role="listbox" className="absolute left-0 right-0 top-full z-10 mt-1 max-h-56 overflow-auto border border-gray-300 bg-white py-1 text-sm shadow-lg">
            {visible.map((p, i) => (
              <li
                key={p.email}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => add({ email: p.email, name: p.name })}
                onMouseEnter={() => setActive(i)}
                className={`cursor-pointer px-3 py-2 ${i === active ? "bg-gray-100" : ""}`}
              >
                <span className="block truncate font-medium text-ink-dark">{p.name}</span>
                <span className="block truncate text-xs text-ink-light">{[p.role, p.email].filter(Boolean).join(" · ")}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {note && (
        <p role="status" className="mt-1.5 text-xs text-brand-700">
          {note}
        </p>
      )}
    </div>
  );
}
