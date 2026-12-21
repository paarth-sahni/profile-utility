"use client";

/**
 * Purpose: one filter of the Profile Hub toolbar, as a compact chip ("Role", or "Role · AI Engineer" once set, with a × to clear
 * it) that opens a small panel under it: an optional search box and a list to pick from. A short list (Experience) has no search
 * box; a long one (Role, Technology, Delivery unit, Department) narrows as you type. Where `allowTyped` is set, text that is not in
 * the list can be used as it is ("contains": the first row of the panel offers it), so a filter can be picked or typed.
 * Keyboard: ArrowDown opens the panel and moves through it, Enter picks, Escape closes and returns to the chip. Picking applies at
 * once. The panel shows at most MAX_SHOWN rows; typing narrows it. Focus uses the app's one blue indicator (globals.css).
 */
import { useEffect, useId, useRef, useState } from "react";

const MAX_SHOWN = 100;

export type PillOption = { value: string; label: string; hint?: string };

type Props = {
  /** The filter's name ("Role"). */
  label: string;
  /** "" = any; otherwise an option's value, or typed text when `allowTyped`. */
  value: string;
  options: PillOption[];
  onChange: (value: string) => void;
  /** The first row of the panel, which clears the filter ("Any role"). */
  anyLabel: string;
  searchable?: boolean;
  allowTyped?: boolean;
  searchPlaceholder?: string;
  disabled?: boolean;
  title?: string;
};

type Row = { key: string; value: string; label: string; hint?: string; kind: "any" | "typed" | "option" };

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

export default function FilterPill({ label, value, options, onChange, anyLabel, searchable = false, allowTyped = false, searchPlaceholder, disabled = false, title }: Props) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [active, setActive] = useState(0);

  const q = norm(text);
  const rows: Row[] = [];
  if (!q) rows.push({ key: "any", value: "", label: anyLabel, kind: "any" });
  else if (allowTyped && !options.some((o) => norm(o.label) === q)) rows.push({ key: "typed", value: text.trim(), label: `Use “${text.trim()}”`, hint: "matches anything containing it", kind: "typed" });
  for (const o of options) if (!q || norm(o.label).includes(q)) rows.push({ key: `o:${o.value}`, value: o.value, label: o.label, hint: o.hint, kind: "option" });
  const shown = rows.slice(0, MAX_SHOWN + 1);
  const clipped = rows.length > shown.length;
  if (clipped) shown.pop();

  const current = options.find((o) => o.value === value);
  const shownValue = current?.label ?? value;
  const set = value !== "";

  const close = (refocus: boolean) => {
    setOpen(false);
    setText("");
    setActive(0);
    if (refocus) trigger.current?.focus();
  };
  const pick = (row: Row | undefined) => {
    if (!row) return;
    onChange(row.value);
    close(true);
  };

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) close(false);
    };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open]);

  useEffect(() => {
    if (open) document.getElementById(`${id}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [open, active, id]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) return setOpen(true);
      if (shown.length > 0) setActive((i) => (i + (e.key === "ArrowDown" ? 1 : -1) + shown.length) % shown.length);
    } else if (e.key === "Enter" && open) {
      e.preventDefault();
      pick(shown[active]);
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      close(true);
    } else if (e.key === "Tab" && open) {
      close(false);
    }
  };

  const tone = set ? "border-brand-500 bg-brand-50 text-brand-700" : "border-gray-300 bg-white text-ink-dark hover:bg-gray-50";

  return (
    <div ref={root} className="relative" onKeyDown={onKey} data-filter-pill={label}>
      <div className={`inline-flex h-8 items-stretch border text-sm ${tone} ${disabled ? "cursor-not-allowed opacity-50" : ""}`}>
        <button
          ref={trigger}
          type="button"
          disabled={disabled}
          title={title}
          aria-haspopup="listbox"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className="flex items-center gap-1.5 px-2.5 disabled:cursor-not-allowed"
        >
          <span className={set ? "font-medium" : "text-ink"}>{label}</span>
          {set && <span className="max-w-[10rem] truncate font-medium" data-filter-value>{shownValue}</span>}
          <svg viewBox="0 0 12 12" className={`h-3 w-3 shrink-0 transition ${open ? "rotate-180" : ""} ${set ? "" : "text-gray-500"}`} aria-hidden="true">
            <path d="M2 4.5l4 4 4-4" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        {set && !disabled && (
          <button type="button" aria-label={`Clear ${label} filter`} onClick={() => onChange("")} className="flex items-center border-l border-brand-200 px-2 hover:bg-brand-100">
            <svg viewBox="0 0 12 12" className="h-3 w-3" aria-hidden="true">
              <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" />
            </svg>
          </button>
        )}
      </div>

      {open && !disabled && (
        <div className="absolute left-0 top-full z-40 mt-1 w-72 max-w-[calc(100vw-2rem)] border border-gray-200 bg-white shadow-lg" data-filter-panel>
          {searchable && (
            <div className="border-b border-gray-100 p-2">
              <input
                autoFocus
                type="text"
                role="combobox"
                aria-expanded="true"
                aria-controls={`${id}-list`}
                aria-activedescendant={`${id}-${active}`}
                aria-label={`Search ${label.toLowerCase()}`}
                autoComplete="off"
                maxLength={100}
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setActive(0);
                }}
                placeholder={searchPlaceholder ?? "Search or type"}
                className="h-9 w-full border border-gray-300 bg-white px-3 text-sm text-ink-dark focus:border-focus focus:outline-none focus:ring-1 focus:ring-focus"
              />
            </div>
          )}
          <ul
            id={`${id}-list`}
            role="listbox"
            aria-label={label}
            tabIndex={searchable ? -1 : 0}
            ref={(el) => {
              if (el && !searchable && document.activeElement === trigger.current) el.focus();
            }}
            className="max-h-64 overflow-auto py-1 outline-none"
          >
            {shown.length === 0 && (
              <li role="presentation" className="px-3 py-2 text-sm text-ink-light">
                Nothing matches.
              </li>
            )}
            {shown.map((r, i) => {
              const selected = r.kind === "any" ? !set : r.kind === "option" && r.value === value;
              return (
                <li
                  key={r.key}
                  id={`${id}-${i}`}
                  role="option"
                  aria-selected={selected}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(r)}
                  onMouseEnter={() => setActive(i)}
                  className={`flex cursor-pointer items-center justify-between gap-3 px-3 py-2 text-sm text-ink-dark ${i === active ? "bg-gray-100" : ""} ${selected ? "font-medium" : ""} ${r.kind === "any" ? "text-ink-light" : ""}`}
                >
                  <span className="min-w-0">
                    <span className="block truncate">{r.label}</span>
                    {r.hint && <span className="block truncate text-xs font-normal text-ink-light">{r.hint}</span>}
                  </span>
                  {selected && (
                    <svg viewBox="0 0 12 12" className="h-3 w-3 shrink-0 text-brand-600" aria-hidden="true">
                      <path d="M2 6.5l2.5 2.5L10 3.5" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  )}
                </li>
              );
            })}
            {clipped && <li role="presentation" className="px-3 py-2 text-xs text-ink-light">Showing the first {MAX_SHOWN}: type to narrow the list.</li>}
          </ul>
        </div>
      )}
    </div>
  );
}
