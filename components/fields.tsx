"use client";

import { createContext, ReactNode, useContext, useId, useRef, useState } from "react";
import { acceptRatingInput } from "@/lib/rating";
import { isNAValue } from "@/lib/schemas";
import { addTags, hasOpenBracket, renameTag, splitTags } from "@/lib/tags";
import ConfirmButton from "./ConfirmButton";
import DragHandle, { startReorderDrag } from "./reorder";

/** A comma or a line break ends an item in the tag input. */
const TAG_SEPARATOR = { test: (v: string) => v.includes(",") || v.includes(String.fromCharCode(10)) || v.includes(String.fromCharCode(13)) };

/** Wording shown wherever an optional section has nothing in it: the generated document leaves it out entirely. */
export const LEFT_OUT_NOTE = "— left out of the document";

/** The red asterisk after the label of a required field (which fields are required is decided by lib/schemas.ts). */
export function RequiredMark() {
  return (
    <span className="text-brand-500" aria-hidden data-required-mark>
      *
    </span>
  );
}

/** The key to the asterisks, once per form. */
export function RequiredHint() {
  return (
    <p className="text-xs text-ink-light" data-required-hint>
      <RequiredMark /> Required field
    </p>
  );
}

/** Lets "Expand all / Collapse all" (and "expand on error") reach every Section inside an Accordion. */
const AccordionContext = createContext<{ mode: "open" | "closed"; tick: number }>({ mode: "closed", tick: 0 });

/** The page-level Expand all / Collapse all signal, for collapsible lists inside the sections (components/useCollapsibleList.ts). */
export const useAccordionSignal = () => useContext(AccordionContext);

/** Wraps the form sections: adds an Expand all / Collapse all control and shares it with each Section. */
export function Accordion({ children, expandTick = 0 }: { children: ReactNode; expandTick?: number }) {
  const [signal, setSignal] = useState<{ mode: "open" | "closed"; tick: number }>({ mode: "closed", tick: 0 });
  // A parent (e.g. "can't generate yet") can ask for everything to open so the user can find the problem fields.
  const [lastExpand, setLastExpand] = useState(expandTick);
  if (expandTick !== lastExpand) {
    setLastExpand(expandTick);
    setSignal((s) => ({ mode: "open", tick: s.tick + 1 }));
  }
  const bump = (mode: "open" | "closed") => setSignal((s) => ({ mode, tick: s.tick + 1 }));
  return (
    <AccordionContext.Provider value={signal}>
      <div className="space-y-3">
        <div className="flex items-center gap-3 text-xs font-medium">
          <RequiredHint />
          <span className="flex-1" />
          <button type="button" onClick={() => bump("open")} className="text-brand-600 hover:underline">
            Expand all
          </button>
          <span className="text-gray-300" aria-hidden>
            |
          </span>
          <button type="button" onClick={() => bump("closed")} className="text-brand-600 hover:underline">
            Collapse all
          </button>
        </div>
        {children}
      </div>
    </AccordionContext.Provider>
  );
}

/** A collapsible form section. Collapsed by default; pass `defaultOpen` for the first one. */
export function Section({
  title,
  children,
  actions,
  onRemove,
  defaultOpen = false,
  empty = false,
  invalid = false,
  reorderable = false,
  required = false,
}: {
  title: string;
  children: ReactNode;
  /** The section itself is required (it has no field label of its own to carry the asterisk, e.g. the external Skills). */
  required?: boolean;
  actions?: ReactNode;
  onRemove?: () => void;
  defaultOpen?: boolean;
  /** True when a field inside has a problem: a small red "Needs attention" tag in the header. */
  invalid?: boolean;
  /** One of a list of sections the user can reorder (its handle goes in `actions`): see components/reorder.tsx. */
  reorderable?: boolean;
  /** True for an OPTIONAL section with nothing real in it: shows that it will be left out of the document. */
  empty?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const bodyId = useId();
  const signal = useContext(AccordionContext);
  const [seenTick, setSeenTick] = useState(signal.tick);
  const [wasInvalid, setWasInvalid] = useState(invalid);
  if (invalid !== wasInvalid) {
    setWasInvalid(invalid);
    if (invalid) setOpen(true);
  }
  if (signal.tick !== seenTick) {
    setSeenTick(signal.tick);
    setOpen(signal.mode === "open");
  }
  return (
    <section className="border border-gray-200 bg-white shadow-sm" data-reorder-item={reorderable ? "" : undefined} data-needs-attention={invalid ? "true" : undefined}>
      <div className="flex items-center justify-between gap-3 px-5 py-3">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls={bodyId}
          className="flex min-w-0 flex-1 items-center gap-3 py-1 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={`shrink-0 text-ink-light transition-transform ${open ? "rotate-90" : ""}`}
            aria-hidden
          >
            <polyline points="9 18 15 12 9 6" />
          </svg>
          <h3 className="min-w-0 truncate text-sm font-medium uppercase tracking-wide text-gray-700">
            {title}
            {required && (
              <>
                {" "}
                <RequiredMark />
              </>
            )}
            {empty && <span className="ml-2 text-xs font-normal normal-case tracking-normal text-gray-400">{LEFT_OUT_NOTE}</span>}
          </h3>
          {invalid && <ProblemTag>Needs attention</ProblemTag>}
        </button>
        {open && (
          <div className="flex items-center gap-2">
            {actions}
            {onRemove && (
              <button
                type="button"
                title="Remove section"
                onClick={onRemove}
                className="p-1 text-gray-400 transition hover:bg-red-50 hover:text-red-500"
              >
                ✕
              </button>
            )}
          </div>
        )}
      </div>
      {/* kept mounted (just hidden) so nothing typed inside is ever lost */}
      <div id={bodyId} hidden={!open} className="space-y-4 border-t border-hairline px-5 pb-5 pt-4">
        {children}
      </div>
    </section>
  );
}

/** The small red tag in a section's or a card's header: "Needs attention", "Project name missing". */
export function ProblemTag({ children }: { children: ReactNode }) {
  return (
    <span data-problem-tag className="inline-flex shrink-0 items-center bg-brand-50 px-2 py-0.5 text-[11px] font-semibold normal-case tracking-normal text-brand-700 ring-1 ring-brand-300">
      {children}
    </span>
  );
}

/** A span of text to highlight (end exclusive), e.g. a registered client name found in a field. */
export type Range = { start: number; end: number };

/**
 * Shows the text of a field with the flagged parts marked, under the field. Long text is cut to a little context around each
 * flagged part. It only displays: nothing is changed or removed for the user, who edits the field themselves.
 */
export function MarkedText({ text, ranges }: { text: string; ranges: Range[] }) {
  const sorted = [...ranges].sort((a, b) => a.start - b.start);
  const CONTEXT = 50;
  const parts: ReactNode[] = [];
  let cursor = 0;
  sorted.forEach((r, i) => {
    if (r.start < cursor || r.end > text.length) return;
    const before = text.slice(cursor, r.start);
    parts.push(
      <span key={`b${i}`}>{text.length > 240 && before.length > CONTEXT * 2 ? `${cursor === 0 ? "…" : ""}${before.slice(0, CONTEXT)} … ${before.slice(-CONTEXT)}` : before}</span>,
      <mark key={`m${i}`} className="bg-brand-100 px-0.5 font-semibold text-brand-700">
        {text.slice(r.start, r.end)}
      </mark>,
    );
    cursor = r.end;
  });
  const rest = text.slice(cursor);
  parts.push(<span key="rest">{text.length > 240 && rest.length > CONTEXT ? `${rest.slice(0, CONTEXT)}…` : rest}</span>);
  return (
    <p className="mt-1 break-words border-l-2 border-brand-500 bg-brand-50/60 px-2 py-1 text-xs text-ink" data-compliance-marks="true">
      <span className="font-medium text-brand-700">Found in this text: </span>
      {parts}
    </p>
  );
}

export function Field({
  label,
  value,
  onChange,
  optional = false,
  numeric = false,
  maxWords,
  hint,
  error,
  highlights,
  rating = false,
  maxLength,
  required = false,
}: {
  label: string;
  /** Required by the validation rules: a red asterisk after the label. */
  required?: boolean;
  value: string;
  onChange: (v: string) => void;
  /** Parts of the text that name a registered client; shown marked under the field. */
  highlights?: Range[];
  /** Longest text the field takes (typing stops there). */
  maxLength?: number;
  /** When true, shows a ✕ to clear the value so this field is left out of the final document (no label text: only required fields are marked). */
  optional?: boolean;
  /** Restrict input to digits — non-digit characters are stripped as the user types. */
  numeric?: boolean;
  /** Cap the input at this many space-separated words (extra words are dropped as you type). */
  maxWords?: number;
  /** Helper text shown under the input (e.g. a live preview of the formatted value). */
  hint?: ReactNode;
  /** A problem with this field: highlights it in red and shows the message under it. */
  error?: string;
  /** A skill rating: above 0 and at most 5, one decimal. Anything else cannot be typed. */
  rating?: boolean;
}) {
  const showNAHint = optional && isNAValue(value);
  const handleChange = (raw: string) => {
    if (rating) {
      onChange(acceptRatingInput(value, raw));
      return;
    }
    let v = numeric ? raw.replace(/[^0-9]/g, "") : raw;
    if (maxWords) {
      const words = v.split(/\s+/);
      // keep the raw text (incl. a trailing space being typed) until it exceeds the cap,
      // then snap back to just the first `maxWords` words.
      if (words.filter(Boolean).length > maxWords) v = words.filter(Boolean).slice(0, maxWords).join(" ");
    }
    onChange(v);
  };
  return (
    <label className="block" data-invalid={error ? "true" : undefined}>
      <span className="mb-1 flex items-center gap-1 text-xs font-medium text-gray-600">
        {label}
        {required && <RequiredMark />}
      </span>
      <div className="relative">
        <input
          type="text"
          inputMode={rating ? "decimal" : numeric ? "numeric" : undefined}
          maxLength={rating ? 3 : maxLength}
          aria-required={required || undefined}
          value={value}
          onChange={(e) => handleChange(e.target.value)}
          className={`w-full border py-2 pl-3 text-sm text-ink focus:border-focus focus:outline-none focus:ring-1 focus:ring-focus ${
            optional ? "pr-8" : "pr-3"
          } ${error ? "border-brand-500 bg-brand-50/40" : showNAHint ? "border-amber-400" : "border-gray-300"}`}
        />
        {optional && value.trim() !== "" && (
          <button
            type="button"
            title="Remove this field from the final document"
            onClick={() => onChange("")}
            className="absolute inset-y-0 right-0 flex items-center px-2 text-gray-400 transition hover:text-red-500"
          >
            ✕
          </button>
        )}
      </div>
      {error && <p className="mt-1 text-xs font-medium text-brand-600">{error}</p>}
      {highlights && highlights.length > 0 && <MarkedText text={value} ranges={highlights} />}
      {hint && !showNAHint && !error && <p className="mt-1 text-xs text-gray-500">{hint}</p>}
      {showNAHint && (
        <p className="mt-1 text-xs text-amber-600">
          Not found in the resume — it will be left out of the final document automatically. Add the real value here
          if you have it.
        </p>
      )}
    </label>
  );
}

export function AreaField({
  label,
  value,
  onChange,
  rows = 4,
  error,
  highlights,
  required = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  /** Parts of the text that name a registered client; shown marked under the field. */
  highlights?: Range[];
  rows?: number;
  /** Required by the validation rules: a red asterisk after the label. */
  required?: boolean;
  /** A problem with this field: highlights it in red and shows the message under it. */
  error?: string;
}) {
  return (
    <label className="block" data-invalid={error ? "true" : undefined}>
      <span className="mb-1 flex items-center gap-1 text-xs font-medium text-gray-600">
        {label}
        {required && <RequiredMark />}
      </span>
      <textarea
        value={value}
        rows={rows}
        aria-required={required || undefined}
        onChange={(e) => onChange(e.target.value)}
        className={`w-full border px-3 py-2 text-sm text-ink focus:border-focus focus:outline-none focus:ring-1 focus:ring-focus ${
          error ? "border-brand-500 bg-brand-50/40" : "border-gray-300"
        }`}
      />
      {error && <p className="mt-1 text-xs font-medium text-brand-600">{error}</p>}
      {highlights && highlights.length > 0 && <MarkedText text={value} ranges={highlights} />}
    </label>
  );
}

export function AddButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="border border-dashed border-brand-300 px-3 py-1.5 text-xs font-medium text-brand-600 hover:bg-brand-50"
    >
      + {label}
    </button>
  );
}

/**
 * Drag handle (reorder) and remove controls for an array item. The item's root element must carry `data-reorder-item` (the
 * handle finds the list from it: components/reorder.tsx). The last remaining item cannot be removed unless `allowRemoveLast`.
 */
export function ItemControls({
  index,
  length,
  onMove,
  onRemove,
  allowRemoveLast = false,
  label,
}: {
  index: number;
  length: number;
  onMove: (from: number, to: number) => void;
  onRemove: (index: number) => void;
  allowRemoveLast?: boolean;
  /** What the item is, for screen readers ("project 2"). */
  label?: string;
}) {
  const btn = "p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700 disabled:opacity-30 disabled:hover:bg-transparent";
  return (
    <span className="flex shrink-0 items-center gap-0.5">
      <DragHandle index={index} length={length} onMove={onMove} label={label ?? `item ${index + 1}`} />
      <button type="button" title="Remove" aria-label={label ? `Remove ${label}` : undefined} className={`${btn} hover:text-red-600`} disabled={length === 1 && !allowRemoveLast} onClick={() => onRemove(index)}>✕</button>
    </span>
  );
}

/**
 * Editable "label and value" rows (the fields of a custom section) with add / remove / reorder. Unlike the other lists it may
 * be emptied completely. A row needs both a label and a value to be printed; `marks` shows what is wrong with either box.
 */
export function FieldPairsEditor({
  label,
  items,
  onChange,
  marks,
  addLabel = "Add field",
  maxLabel,
  maxValue,
}: {
  label?: string;
  items: { label: string; value: string }[];
  onChange: (items: { label: string; value: string }[]) => void;
  marks?: (index: number) => { label?: string; value?: string };
  addLabel?: string;
  maxLabel?: number;
  maxValue?: number;
}) {
  const update = (i: number, patch: Partial<{ label: string; value: string }>) => onChange(items.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const box = (error?: string) =>
    `w-full border px-3 py-1.5 text-sm text-ink focus:border-focus focus:outline-none focus:ring-1 focus:ring-focus ${error ? "border-brand-500 bg-brand-50/40" : "border-gray-300"}`;
  return (
    <div>
      {label && <span className="mb-1 block text-xs font-medium text-gray-600">{label}</span>}
      <div className="space-y-2">
        {items.length === 0 && <p className="text-xs text-gray-400">No fields yet: add one, or use only the description below.</p>}
        {items.map((row, i) => {
          const m = marks?.(i) ?? {};
          return (
            <div key={i} className="flex items-start gap-2" data-reorder-item data-invalid={m.label || m.value ? "true" : undefined}>
              <div className="grid w-full gap-2 sm:grid-cols-[2fr_3fr]">
                <div>
                  <input type="text" aria-label={`Field ${i + 1}, label`} placeholder="Label, e.g. Languages" maxLength={maxLabel} value={row.label} onChange={(e) => update(i, { label: e.target.value })} className={box(m.label)} />
                  {m.label && <p className="mt-1 text-xs font-medium text-brand-600">{m.label}</p>}
                </div>
                <div>
                  <input type="text" aria-label={`Field ${i + 1}, value`} placeholder="Value, e.g. English, Hindi" maxLength={maxValue} value={row.value} onChange={(e) => update(i, { value: e.target.value })} className={box(m.value)} />
                  {m.value && <p className="mt-1 text-xs font-medium text-brand-600">{m.value}</p>}
                </div>
              </div>
              <ItemControls
                index={i}
                length={items.length}
                allowRemoveLast
                label={`field ${i + 1}`}
                onMove={(from, to) => onChange(moveItem(items, from, to))}
                onRemove={(idx) => onChange(items.filter((_, j) => j !== idx))}
              />
            </div>
          );
        })}
        <AddButton label={addLabel} onClick={() => onChange([...items, { label: "", value: "" }])} />
      </div>
    </div>
  );
}

export function moveItem<T>(arr: T[], from: number, to: number): T[] {
  const next = [...arr];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/** Editable list of plain strings with add / remove / reorder. */
export function StringListEditor({
  label,
  items,
  onChange,
  addLabel = "Add item",
  multiline = false,
  marks,
}: {
  label?: string;
  items: string[];
  onChange: (items: string[]) => void;
  addLabel?: string;
  multiline?: boolean;
  /** Per-item problem and highlighted parts (e.g. a registered client name inside a bullet). */
  marks?: (index: number) => { error?: string; highlights?: Range[] };
}) {
  const update = (i: number, v: string) => onChange(items.map((s, j) => (j === i ? v : s)));
  return (
    <div>
      {label && <span className="mb-1 block text-xs font-medium text-gray-600">{label}</span>}
      <div className="space-y-2">
        {items.map((item, i) => {
          const mark = marks?.(i);
          const box = `w-full border px-3 py-1.5 text-sm text-ink focus:border-focus focus:outline-none focus:ring-1 focus:ring-focus ${
            mark?.error ? "border-brand-500 bg-brand-50/40" : "border-gray-300"
          }`;
          return (
          <div key={i} className="flex items-start gap-2" data-reorder-item data-invalid={mark?.error ? "true" : undefined}>
            <div className="w-full">
            {multiline ? (
              <textarea value={item} rows={2} onChange={(e) => update(i, e.target.value)} className={box} />
            ) : (
              <input type="text" value={item} onChange={(e) => update(i, e.target.value)} className={box} />
            )}
            {mark?.error && <p className="mt-1 text-xs font-medium text-brand-600">{mark.error}</p>}
            {mark?.highlights && mark.highlights.length > 0 && <MarkedText text={item} ranges={mark.highlights} />}
            </div>
            <ItemControls
              index={i}
              length={items.length}
              label={`item ${i + 1}`}
              onMove={(from, to) => onChange(moveItem(items, from, to))}
              onRemove={(idx) => onChange(items.filter((_, j) => j !== idx))}
            />
          </div>
          );
        })}
        <AddButton label={addLabel} onClick={() => onChange([...items, ""])} />
      </div>
    </div>
  );
}

/** Expand all / Collapse all for one list of cards (projects, employers). */
export function ListExpandControls({ onAll, what }: { onAll: (open: boolean) => void; what: string }) {
  return (
    <div className="flex justify-end gap-3 text-xs font-medium">
      <button type="button" onClick={() => onAll(true)} className="text-brand-600 hover:underline" aria-label={`Expand all ${what}`}>
        Expand all
      </button>
      <span className="text-gray-300" aria-hidden>
        |
      </span>
      <button type="button" onClick={() => onAll(false)} className="text-brand-600 hover:underline" aria-label={`Collapse all ${what}`}>
        Collapse all
      </button>
    </div>
  );
}

/**
 * A card of an item list that collapses to one line: "Project N – name – dates", the drag handle and a bin button that asks
 * before removing (components/ConfirmButton.tsx). When a field in it has a problem (a required field, a registered client
 * name) the card is white with a red outline and a small red tag in the header says what is missing ("Project name
 * missing"), or "Needs attention" for other problems. A card with nothing filled in is neutral: dashed, with "Empty
 * project: add details or remove it" (an empty entry is not an error: the document leaves it out). The toggle is a button with aria-expanded and aria-controls; a
 * collapsed body stays in the page, hidden.
 */
export function CollapsibleItemCard({
  title,
  itemKind,
  itemName,
  index,
  length,
  open,
  onToggle,
  needsAttention = false,
  problems = [],
  empty = false,
  onMove,
  onRemove,
  children,
}: {
  title: string;
  /** "project" or "employer": the bin's name and the confirmation wording. */
  itemKind: string;
  /** The item's own name for the confirmation ("Remove "<name>"..."); empty says "this project". */
  itemName: string;
  index: number;
  length: number;
  open: boolean;
  onToggle: () => void;
  needsAttention?: boolean;
  /** Short tags for the header, e.g. ["Project name missing"]. */
  problems?: string[];
  /** Nothing filled in yet: a neutral dashed card saying "Empty project: add details or remove it" (never red). */
  empty?: boolean;
  onMove: (from: number, to: number) => void;
  onRemove: (index: number) => void;
  children: ReactNode;
}) {
  const bodyId = useId();
  const name = itemName.trim();
  const tags = needsAttention ? (problems.length ? problems : ["Needs attention"]) : [];
  return (
    <div
      className={`border ${
        needsAttention ? "border-brand-500 bg-white ring-1 ring-brand-500" : empty ? "border-dashed border-gray-300 bg-white" : "border-gray-200 bg-gray-50"
      }`}
      data-reorder-item
      data-item-card={index}
      data-needs-attention={needsAttention ? "true" : undefined}
      data-empty-item={empty && !needsAttention ? "true" : undefined}
    >
      <div className="flex items-center justify-between gap-3 px-4 py-2.5">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={bodyId}
          className="flex min-w-0 flex-1 flex-wrap items-center gap-2 py-1 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 text-ink-light transition-transform ${open ? "rotate-90" : ""}`} aria-hidden>
            <polyline points="9 18 15 12 9 6" />
          </svg>
          <span className="min-w-0 truncate text-xs font-semibold text-gray-600">{title}</span>
          {tags.map((t) => (
            <ProblemTag key={t}>{t}</ProblemTag>
          ))}
          {empty && !needsAttention && (
            <span data-empty-note className="text-[11px] font-normal text-ink-light">
              Empty {itemKind}: add details or remove it
            </span>
          )}
        </button>
        <span className="flex shrink-0 items-center gap-0.5">
          <DragHandle index={index} length={length} onMove={onMove} label={title.split(" – ")[0]} />
          <ConfirmButton
            ariaLabel={`Remove ${itemKind}`}
            title={`Remove this ${itemKind}?`}
            message={`Are you sure you want to remove ${name ? `“${name}”` : `this ${itemKind}`} from your profile?`}
            confirmLabel="Yes, remove"
            disabled={length === 1}
            onConfirm={() => onRemove(index)}
            className="p-1 text-gray-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30 disabled:hover:bg-transparent"
          />
        </span>
      </div>
      <div id={bodyId} hidden={!open} className="space-y-3 px-4 pb-4">
        {children}
      </div>
    </div>
  );
}

/** Collapsed bar for an optional section the user removed; "Restore" brings the editor back. */
export function RemovedSection({ title, onRestore }: { title: string; onRestore: () => void }) {
  return (
    <div className="flex items-center justify-between border border-dashed border-gray-300 bg-gray-50 px-5 py-3">
      <span className="text-sm text-gray-400">
        <span className="font-medium uppercase tracking-wide">{title}</span>
        <span className="ml-2">{LEFT_OUT_NOTE}</span>
      </span>
      <button type="button" onClick={onRestore} className="text-xs font-medium text-brand-600 hover:underline">
        Restore
      </button>
    </div>
  );
}

/**
 * Compact editor for SHORT list items (tools, domains, languages, certifications, skills): the items show as chips, with a
 * dashed "+ Add a new <item>" button under them. The button opens a small input: Enter adds what was typed and keeps the
 * input open for the next one; pasting "a, b, c" adds all of them; blanks and duplicates (any case) are skipped. Escape
 * closes it and drops what was typed; clicking away closes it and keeps what was typed. Chips are reordered by dragging
 * (the grip on the left or the chip itself) or with the arrow keys on the grip. A chip is edited with its pencil or by double-clicking
 * it: Enter or clicking away saves, Escape cancels, and emptying it removes it. The data is still a plain string[].
 */
export function TagInput({
  label,
  items,
  onChange,
  placeholder = "Type and press Enter",
  addLabel = "item",
  error,
  itemError,
}: {
  label?: string;
  items: string[];
  onChange: (items: string[]) => void;
  placeholder?: string;
  /** What one item is called, for the button: "+ Add a new <addLabel>" ("tool", "certificate", ...). */
  addLabel?: string;
  error?: string;
  /** Problem with the item at this position of `items` (e.g. a registered client name): the chip turns red. */
  itemError?: (index: number) => string | undefined;
}) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  // set by Escape, so the blur that may follow as the input goes away does not add the text Escape dropped
  const dropped = useRef(false);
  const tags = items.map((t) => t.trim()).filter(Boolean);
  // chips skip blank items, so keep each chip's position in `items` to look its problem up
  const chipProblems = items.flatMap((t, idx) => (t.trim() && itemError?.(idx) ? [t.trim()] : []));

  const commit = (text: string) => {
    if (splitTags(text).length) onChange(addTags(tags, text));
    setDraft("");
  };
  const close = () => {
    setAdding(false);
    setDraft("");
  };

  return (
    <div data-invalid={error || chipProblems.length > 0 ? "true" : undefined} data-tag-input>
      {label && <span className="mb-1 block text-xs font-medium text-gray-600">{label}</span>}
      {tags.length > 0 && (
        <div className={`mb-2 flex flex-wrap items-center gap-1.5 ${error ? "border border-brand-500 bg-brand-50/40 p-1.5" : ""}`}>
          {tags.map((t, i) => (
            <Chip
              key={`${t}-${i}`}
              text={t}
              index={i}
              length={tags.length}
              problem={chipProblems.includes(t)}
              onMove={(from, to) => onChange(moveItem(tags, from, to))}
              onRemove={() => onChange(tags.filter((_, j) => j !== i))}
              onRename={(next) => onChange(renameTag(tags, i, next))}
            />
          ))}
        </div>
      )}
      {adding ? (
        <input
          type="text"
          autoFocus
          value={draft}
          placeholder={placeholder}
          aria-label={`Add a new ${addLabel}`}
          onChange={(e) => {
            const v = e.target.value;
            // a typed or pasted comma / line break finishes the item(s), unless it sits inside an open bracket
            if (TAG_SEPARATOR.test(v) && !hasOpenBracket(v)) commit(v);
            else setDraft(v);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commit(draft);
            } else if (e.key === "Escape") {
              e.preventDefault();
              dropped.current = true;
              close();
            }
          }}
          onBlur={() => {
            if (!dropped.current) commit(draft);
            setAdding(false);
          }}
          // looks like the chips (12px text, their padding, square corners, thin border); 34px tall; at least 220px wide and growing with
          // what is typed (field-sizing: content) up to the field's width; the usual focus ring
          className="h-[34px] min-w-[220px] max-w-full border border-hairline bg-white px-2.5 text-xs text-ink [field-sizing:content] placeholder:text-ink-light focus:border-focus focus:outline-none focus:ring-1 focus:ring-focus"
        />
      ) : (
        <AddButton
          label={`Add a new ${addLabel}`}
          onClick={() => {
            dropped.current = false;
            setAdding(true);
          }}
        />
      )}
      {error && <p className="mt-1 text-xs font-medium text-brand-600">{error}</p>}
      {!error && chipProblems.length > 0 && (
        <p className="mt-1 text-xs font-medium text-brand-600" data-compliance-marks="true">
          Registered client, company or project name found: {chipProblems.map((t) => `“${t}”`).join(", ")}. Remove or rephrase it.
        </p>
      )}
    </div>
  );
}

/** One chip: grip (drag, or arrow keys), the text, a pencil (or double-click) to edit it, and ✕. The chip's body drags too, through its grip. */
function Chip({
  text,
  index,
  length,
  problem,
  onMove,
  onRemove,
  onRename,
}: {
  text: string;
  index: number;
  length: number;
  problem: boolean;
  onMove: (from: number, to: number) => void;
  onRemove: () => void;
  /** The edited text (blank removes the chip; the caller keeps the list free of duplicates). */
  onRename: (next: string) => void;
}) {
  const grip = useRef<HTMLSpanElement>(null);
  const movable = length > 1;
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(text);
  // set by Escape, so the blur that follows as the input goes away does not save the text Escape dropped
  const cancelled = useRef(false);

  const startEdit = () => {
    cancelled.current = false;
    setValue(text);
    setEditing(true);
  };
  const finish = (save: boolean) => {
    setEditing(false);
    if (save && value.trim() !== text) onRename(value);
  };

  if (editing) {
    return (
      <input
        type="text"
        autoFocus
        data-chip-edit
        value={value}
        aria-label={`Edit ${text}`}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            finish(true);
          } else if (e.key === "Escape") {
            e.preventDefault();
            cancelled.current = true;
            finish(false);
          }
        }}
        onBlur={() => {
          if (!cancelled.current) finish(true);
        }}
        className="h-[28px] min-w-[120px] max-w-full border border-focus bg-white px-2 text-xs text-ink [field-sizing:content] focus:outline-none focus:ring-1 focus:ring-focus"
      />
    );
  }

  return (
    <span
      data-reorder-item
      data-reorder-axis="x"
      data-chip
      title="Double-click to edit"
      onDoubleClick={(e) => {
        if ((e.target as HTMLElement).closest("button:not([data-drag-handle])")) return;
        startEdit();
      }}
      onPointerDown={(e) => {
        const handle = grip.current?.querySelector<HTMLElement>("[data-drag-handle]");
        if (!movable || !handle || (e.target as HTMLElement).closest("button")) return; // the grip, pencil and ✕ handle their own presses
        startReorderDrag(e, handle, onMove, "wrap");
      }}
      className={`inline-flex select-none items-center gap-1 py-1 pl-1 pr-2 text-xs text-ink ring-1 transition-[scale] ${
        movable ? "cursor-grab touch-none active:cursor-grabbing" : ""
      } ${problem ? "bg-brand-100 font-semibold text-brand-700 ring-brand-500" : "bg-cream ring-hairline"}`}
    >
      <span ref={grip} className="inline-flex">
        <DragHandle index={index} length={length} onMove={onMove} label={text} layout="wrap" icon="grip" />
      </span>
      {text}
      <button
        type="button"
        aria-label={`Edit ${text}`}
        title="Edit"
        onClick={startEdit}
        className="ml-0.5 p-0.5 text-gray-400 transition hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
      >
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M12 20h9" />
          <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z" />
        </svg>
      </button>
      <button type="button" aria-label={`Remove ${text}`} title="Remove" onClick={onRemove} className="p-0.5 text-gray-400 transition hover:text-brand-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus">
        ✕
      </button>
    </span>
  );
}
