"use client";

/**
 * Purpose: the internal Edit page's skills as a modern data-grid table (the look of MUI's DataGrid "row ordering" demo, built with
 * Tailwind and the InfoBeans tokens, no MUI dependency). One row per skill: drag handle | Skill * | Rating * | remove (✕), in a plain bordered grid. A footer below holds "+ Add a new skill".
 *
 * Rules and behaviour: the rating follows the same rule as everywhere (above 0, at most 5, one decimal: acceptRatingInput). A row's
 * problems (a required field, a registered client name) show in its cell, and the cell is marked data-invalid so "go to the first
 * problem" finds it. Every input has its own name for screen readers ("Skill 3 name", "Skill 3 rating"), and every button says which
 * skill it acts on. Keyboard: Enter in a name moves to its rating; Enter in a rating moves to the next row's name, and on the last
 * row it adds a new skill (when the row is filled in). After "Add skill" the new row's name box gets the focus.
 */
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { acceptRatingInput } from "@/lib/rating";
import type { InternalResume } from "@/lib/schemas";
import { MarkedText, RequiredMark, moveItem, type Range } from "./fields";
import DragHandle from "./reorder";

type Skill = InternalResume["skills"][number];
type Marks = { error?: string; highlights?: Range[] };

export default function SkillsTable({
  skills,
  onChange,
  marks,
}: {
  skills: Skill[];
  onChange: (skills: Skill[]) => void;
  /** The problem and the marked parts of a field, by path ("skills.2.name", "skills.2.rating"). */
  marks: (path: string) => Marks;
}) {
  const id = useId();
  const tableRef = useRef<HTMLTableElement>(null);
  const [focusRow, setFocusRow] = useState<number | null>(null);
  useEffect(() => {
    if (focusRow === null) return;
    tableRef.current?.querySelector<HTMLInputElement>(`[data-skill-row='${focusRow}'] input`)?.focus();
    setFocusRow(null);
  }, [focusRow]);

  const setAt = (i: number, patch: Partial<Skill>) => onChange(skills.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const addSkill = () => {
    onChange([...skills, { name: "", rating: "" }]);
    setFocusRow(skills.length);
  };
  const inputIn = (row: number, which: "name" | "rating") =>
    tableRef.current?.querySelector<HTMLInputElement>(`[data-skill-row='${row}'] input[data-skill-${which}]`) ?? null;

  function onNameKey(e: KeyboardEvent<HTMLInputElement>, i: number) {
    if (e.key !== "Enter") return;
    e.preventDefault();
    inputIn(i, "rating")?.focus();
  }
  function onRatingKey(e: KeyboardEvent<HTMLInputElement>, i: number) {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (i < skills.length - 1) inputIn(i + 1, "name")?.focus();
    else if (skills[i].name.trim() && skills[i].rating.trim()) addSkill();
  }

  // a cell input has no box of its own (like a grid cell); the blue ring shows which cell is being edited
  const box = (bad: boolean) =>
    `w-full bg-transparent px-3 py-3 text-sm text-ink placeholder:text-gray-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-inset focus:ring-focus ${bad ? "bg-brand-50" : ""}`;
  const cell = "border-b border-r border-gray-300 p-0 align-top";
  const head = "border-b border-r border-gray-300 bg-gray-100 px-3 py-2.5 text-left text-xs font-semibold text-ink";

  return (
    <div className="overflow-hidden border border-gray-300 bg-white">
      <div className="overflow-x-auto">
        <table ref={tableRef} className="w-full min-w-[22rem] border-collapse text-sm [&_tr>:last-child]:border-r-0 [&_tbody_tr:last-child>td]:border-b-0">
          <caption className="sr-only">Skills, each with a rating out of 5</caption>
          <thead>
            <tr>
              <th scope="col" className={`${head} w-10 px-0`}>
                <span className="sr-only">Reorder</span>
              </th>
              <th scope="col" className={head}>
                Skill <RequiredMark />
              </th>
              <th scope="col" className={`${head} w-40`}>
                Rating <RequiredMark /> <span className="font-normal text-gray-500">(out of 5)</span>
              </th>
              <th scope="col" className={`${head} w-11 px-0`}>
                <span className="sr-only">Remove</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {skills.map((s, i) => {
              const n = i + 1;
              const name = marks(`skills.${i}.name`);
              const rating = marks(`skills.${i}.rating`);
              const nameErr = name.error ? `${id}-name-${i}` : undefined;
              const ratingErr = rating.error ? `${id}-rating-${i}` : undefined;
              return (
                <tr key={i} data-skill-row={i} data-reorder-item className="group bg-white align-top transition-colors hover:bg-gray-50 focus-within:bg-gray-50">
                  <td className={`${cell} text-center`}>
                    <DragHandle icon="grip" className="mt-3" index={i} length={skills.length} label={`skill ${n}`} onMove={(from, to) => onChange(moveItem(skills, from, to))} />
                  </td>
                  <td className={cell} data-invalid={name.error ? "true" : undefined}>
                    <input
                      type="text"
                      data-skill-name
                      aria-label={`Skill ${n} name`}
                      aria-invalid={name.error ? true : undefined}
                      aria-describedby={nameErr}
                      placeholder="e.g. Python"
                      value={s.name}
                      onChange={(e) => setAt(i, { name: e.target.value })}
                      onKeyDown={(e) => onNameKey(e, i)}
                      className={box(!!name.error)}
                    />
                    {name.error && (
                      <p id={nameErr} className="px-3 pb-2 text-xs font-medium text-brand-600">
                        {name.error}
                      </p>
                    )}
                    {name.highlights && name.highlights.length > 0 && (
                      <div className="px-3 pb-2">
                        <MarkedText text={s.name} ranges={name.highlights} />
                      </div>
                    )}
                  </td>
                  <td className={cell} data-invalid={rating.error ? "true" : undefined}>
                    <input
                      type="text"
                      data-skill-rating
                      inputMode="decimal"
                      maxLength={3}
                      placeholder="e.g. 4.5"
                      aria-label={`Skill ${n} rating`}
                      aria-invalid={rating.error ? true : undefined}
                      aria-describedby={ratingErr}
                      value={s.rating}
                      onChange={(e) => setAt(i, { rating: acceptRatingInput(s.rating, e.target.value) })}
                      onKeyDown={(e) => onRatingKey(e, i)}
                      className={box(!!rating.error)}
                    />
                    {rating.error && (
                      <p id={ratingErr} className="px-3 pb-2 text-xs font-medium text-brand-600">
                        {rating.error}
                      </p>
                    )}
                  </td>
                  <td className={`${cell} whitespace-nowrap text-center`}>
                    <button
                      type="button"
                      className="mt-1.5 p-1.5 text-gray-400 transition hover:bg-brand-50 hover:text-brand-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-gray-400"
                      aria-label={`Remove skill ${n}`}
                      title={skills.length === 1 ? "The last skill cannot be removed" : "Remove"}
                      disabled={skills.length === 1}
                      onClick={() => onChange(skills.filter((_, j) => j !== i))}
                    >
                      ✕
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-300 bg-gray-50 px-3 py-2">
        <button
          type="button"
          onClick={addSkill}
          className="border border-dashed border-brand-300 bg-white px-3 py-1.5 text-xs font-medium text-brand-600 hover:bg-brand-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
        >
          + Add a new skill
        </button>
        <p className="text-xs text-ink-light">
          {skills.length} {skills.length === 1 ? "skill" : "skills"}
          {skills.length > 1 && " · drag the dots to reorder"}
        </p>
      </div>
    </div>
  );
}
