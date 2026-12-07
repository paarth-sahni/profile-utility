/**
 * Purpose: turns a profile's free-text experience line ("8+ Years of Industry Experience") into a number of years and an
 * experience range, for the Profile Hub filter. The line is only checked as non-empty when a profile is saved (lib/schemas.ts), so
 * what is stored varies: "8+ Years of Industry Experience", "3+ Years", "Fresher (3 months of internship experience)",
 * "Final Year MBA Student", free text. This is the ONE parser: anything it cannot read is `null` / "unknown" and is shown as such
 * in the filter, never guessed. Pure; unit-tested in lib/experience.test.ts.
 */

export type ExperienceBucket = "0-2" | "3-5" | "6-9" | "10+" | "unknown";

/** `label` is short (it shows on the filter chip); `hint` is the second line in the list. */
export const EXPERIENCE_BUCKETS: { id: ExperienceBucket; label: string; hint?: string }[] = [
  { id: "0-2", label: "0–2 years", hint: "includes freshers" },
  { id: "3-5", label: "3–5 years" },
  { id: "6-9", label: "6–9 years" },
  { id: "10+", label: "10+ years" },
  { id: "unknown", label: "Not stated", hint: "the profile has no readable number of years" },
];

/** More than this is a typo or a year ("2019 years"), not an experience. */
const MAX_YEARS = 60;

/**
 * Years of experience stated in the line, or null when it states none:
 *   "Fresher ..." -> 0; "<1 year", "less than 1 year" -> 0; "8+ Years ...", "5 yrs", "5.5 years" -> that number;
 *   "10-12 years" -> the lower bound (10); "2 years 6 months" -> 2.5; "6 months" -> 0.5; anything else -> null.
 */
export function parseExperienceYears(text: string | null | undefined): number | null {
  const t = (text ?? "").trim().toLowerCase();
  if (!t) return null;
  if (/^fresher\b/.test(t)) return 0;
  if (/^(?:<\s*|less than\s+)1\s*(?:years?|yrs?)\b/.test(t)) return 0;
  const y = /(\d+(?:\.\d+)?)(?:\s*[-–]\s*\d+(?:\.\d+)?)?\s*\+?\s*(?:years?|yrs?)\b/.exec(t);
  if (y) {
    let years = Number(y[1]);
    const months = /^\s*(?:and\s+|&\s*|,\s*)?(\d+)\s*(?:months?|mos?)\b/.exec(t.slice(y.index + y[0].length));
    if (months) years += Number(months[1]) / 12;
    return years <= MAX_YEARS ? years : null;
  }
  const months = /^(\d+)\s*\+?\s*(?:months?|mos?)\b/.exec(t);
  return months ? Number(months[1]) / 12 : null;
}

/** The range for a number of years (null = the line stated none). */
export function experienceBucket(years: number | null): ExperienceBucket {
  if (years === null) return "unknown";
  if (years < 3) return "0-2";
  if (years < 6) return "3-5";
  if (years < 10) return "6-9";
  return "10+";
}

/** Shortcut: the range for an experience line. */
export const experienceBucketOf = (text: string | null | undefined): ExperienceBucket => experienceBucket(parseExperienceYears(text));

/**
 * A gentle tip for the Edit step when the experience line states no readable number of years (it then cannot be found by the
 * Profile Hub's Experience filter); undefined for an empty line (that is already a required-field error) and for a readable one.
 * Never blocks saving or downloading.
 */
export function experienceHint(text: string | null | undefined): string | undefined {
  if (!(text ?? "").trim() || parseExperienceYears(text) !== null) return undefined;
  return 'Tip: state the years, e.g. "8+ Years of Industry Experience" (or "Fresher"), so this profile shows up when managers filter by experience.';
}

/** True for a value the filter accepts (?exp=). */
export const isExperienceBucket = (v: string): v is ExperienceBucket => EXPERIENCE_BUCKETS.some((b) => b.id === v);
