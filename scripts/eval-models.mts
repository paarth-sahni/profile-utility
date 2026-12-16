/**
 * Purpose: compares LLM models on resume extraction. Runs the REAL pipeline (lib/extract.ts: same prompts, schema, repair and
 * backstops as the app, EXTERNAL template) on every PDF in eval/resumes/, once per model, one run at a time, with every
 * LLM_MODEL_* set to that model. Records success / error, schema validity, time, tokens and cost in ₹, and writes:
 *   eval/out/results.json  raw results (resume content; git-ignored)
 *   eval/out/report.html   summary table + per-resume side-by-side fields, disagreements highlighted (git-ignored)
 *   eval/out/summary.md    the summary table only, no resume content
 * Never prints resume text: the terminal shows only resume numbers, models, timings and error codes.
 *
 *   npx tsx --require ./scripts/stubServerOnly.cjs --env-file=.env.local scripts/eval-models.mts [--with-haiku] [--limit N] [--report-only]
 *
 *   --with-haiku   also run claude-haiku-4-5 (off by default: broken on the gateway, "Missing Anthropic API Key")
 *   --limit N      only the first N resumes (smoke test)
 *   --effort E     LLM_REASONING_EFFORT for the runs (low | medium | high; default: the env value, as the app reads it)
 *   --out DIR      output folder under eval/ (default eval/out)
 *   --report-only  rebuild report.html / summary.md from <out>/results.json without calling any model
 *
 * Token usage is read by wrapping the OpenAI SDK's chat.completions.create in this process only; the app code is unchanged. The
 * wrapper also asks the gateway (LiteLLM) not to answer from its cache (`cache: {"no-cache": true}`), so repeat runs are timed for real.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import OpenAI from "openai";
import { extractProfile } from "../lib/extract";
import { ExtractError } from "../lib/extract.types";
import { getServerConfig } from "../lib/serverConfig";

/* ---------- configuration ---------- */

const INR_PER_USD = 94;
const UPLOADS_PER_YEAR = 39_070;

interface ModelSpec {
  id: string;
  label: string;
  /** USD per 1M tokens */
  inPrice: number;
  outPrice: number;
}

const MODELS: ModelSpec[] = [
  { id: "accounts/fireworks/models/glm-5p3-flash", label: "GLM 5.3 Flash", inPrice: 0.15, outPrice: 0.5 },
  { id: "deepseek-v4p1-flash", label: "DeepSeek V4.1 Flash", inPrice: 0.3, outPrice: 1.2 },
  { id: "gpt-5.4-mini", label: "GPT-5.4 mini", inPrice: 0.75, outPrice: 4.5 },
];
const HAIKU: ModelSpec = { id: "claude-haiku-4-5", label: "Claude Haiku 4.5", inPrice: 1, outPrice: 5 };

const ROOT = process.cwd();
const RESUME_DIR = path.join(ROOT, "eval", "resumes");
const argv = process.argv.slice(2);
const flag = (name: string) => argv.includes(name);
const opt = (name: string) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : undefined);
const limit = opt("--limit") ? Number(opt("--limit")) : Infinity;
const effortArg = opt("--effort");
if (effortArg) {
  if (!["low", "medium", "high"].includes(effortArg)) throw new Error("--effort must be low, medium or high");
  process.env.LLM_REASONING_EFFORT = effortArg;
}
const OUT_DIR = path.join(ROOT, "eval", opt("--out") ?? "out");
const RESULTS = path.join(OUT_DIR, "results.json");
const models = flag("--with-haiku") ? [...MODELS, HAIKU] : MODELS;

/* ---------- token capture ---------- */

interface CallLog {
  ok: boolean;
  inTokens: number;
  outTokens: number;
  /** shape of the answer only (never its text): finish_reason, content length, reasoning tokens, whether it parses as JSON */
  shape?: string;
  /** provider error: status, type/code and a capped message (never failed_generation, which carries resume data) */
  error?: string;
}
let calls: CallLog[] = [];

const describe = (e: unknown): string => {
  if (!(e instanceof OpenAI.APIError)) return e instanceof Error ? `${e.name}: ${e.message.slice(0, 200)}` : "unknown error";
  const body = (e.error ?? {}) as { type?: unknown; code?: unknown; message?: unknown };
  const message = typeof body.message === "string" ? body.message : e.message;
  return `${e.status ?? "n/a"} ${String(body.code ?? body.type ?? e.code ?? "")} ${message.slice(0, 300)}`.trim();
};

type CreateFn = (...a: unknown[]) => Promise<unknown>;
interface Usage { prompt_tokens?: number; completion_tokens?: number; completion_tokens_details?: { reasoning_tokens?: number } }
interface Answer { usage?: Usage; choices?: { finish_reason?: string; message?: { content?: string | null } }[] }
const shapeOf = (res: Answer): string => {
  const ch = res.choices?.[0];
  const content = ch?.message?.content ?? "";
  let json = false;
  try {
    JSON.parse(content);
    json = true;
  } catch {}
  return `finish=${ch?.finish_reason ?? "?"} len=${content.length} json=${json} reasoning=${res.usage?.completion_tokens_details?.reasoning_tokens ?? "?"}`;
};
/** Wraps chat.completions.create of one copy of the SDK (the app may load the CJS build while this script loads the ESM one). */
function hook(Sdk: typeof OpenAI) {
  const proto = Sdk.Chat.Completions.prototype as unknown as { create: CreateFn; __evalHooked?: boolean };
  if (proto.__evalHooked) return;
  proto.__evalHooked = true;
  const original = proto.create;
  proto.create = function (this: unknown, ...a: unknown[]) {
    a[0] = { ...(a[0] as object), cache: { "no-cache": true } };
    return original.apply(this, a).then(
      (res) => {
        const r = res as Answer;
        calls.push({ ok: true, inTokens: r.usage?.prompt_tokens ?? 0, outTokens: r.usage?.completion_tokens ?? 0, shape: shapeOf(r) });
        return res;
      },
      (e: unknown) => {
        calls.push({ ok: false, inTokens: 0, outTokens: 0, error: describe(e) });
        throw e;
      },
    );
  };
}
hook(OpenAI);
hook((createRequire(import.meta.url)("openai") as { default: typeof OpenAI }).default);

/* ---------- run ---------- */

interface RunResult {
  resume: string;
  model: string;
  success: boolean;
  error?: string;
  schemaValid: boolean;
  issues: string[];
  ms: number;
  inTokens: number;
  outTokens: number;
  llmCalls: number;
  /** per LLM call: answer shape or provider error, no content */
  callLog: string[];
  inr: number;
  data?: unknown;
}

const costInr = (m: ModelSpec, inT: number, outT: number) => ((inT * m.inPrice + outT * m.outPrice) / 1e6) * INR_PER_USD;

async function runOne(file: string, m: ModelSpec): Promise<RunResult> {
  process.env.LLM_MODEL_ANALYZE = m.id;
  process.env.LLM_MODEL_EXTRACT = m.id;
  process.env.LLM_MODEL_FALLBACK = m.id;
  calls = [];
  const buf = readFileSync(path.join(RESUME_DIR, file));
  const t0 = performance.now();
  let result: Awaited<ReturnType<typeof extractProfile>> | undefined;
  let error: string | undefined;
  try {
    result = await extractProfile(buf, "external");
  } catch (e) {
    const apiErrors = calls.filter((c) => !c.ok).map((c) => c.error);
    const base = e instanceof ExtractError ? `${e.code}: ${e.message}` : describe(e);
    error = apiErrors.length ? `${base} | provider: ${apiErrors.join(" ; ")}` : base;
  }
  const ms = Math.round(performance.now() - t0);
  const inTokens = calls.reduce((s, c) => s + c.inTokens, 0);
  const outTokens = calls.reduce((s, c) => s + c.outTokens, 0);
  const issues = result ? result.issues.map((i) => `${i.path}: ${i.message}`) : [];
  return {
    resume: file,
    model: m.id,
    success: !!result,
    error,
    schemaValid: !!result && issues.length === 0,
    issues,
    ms,
    inTokens,
    outTokens,
    llmCalls: calls.length,
    callLog: calls.map((c) => (c.ok ? `${c.inTokens}/${c.outTokens} ${c.shape}` : `ERROR ${c.error}`)),
    inr: costInr(m, inTokens, outTokens),
    data: result?.data,
  };
}

/* ---------- summary ---------- */

interface Summary {
  label: string;
  id: string;
  runs: number;
  ok: number;
  valid: number;
  avgMs: number;
  worstMs: number;
  avgIn: number;
  avgOut: number;
  avgInr: number;
  yearInr: number;
}

function summarise(results: RunResult[], specs: ModelSpec[]): Summary[] {
  return specs
    .map((m) => {
      const rs = results.filter((r) => r.model === m.id);
      if (!rs.length) return null;
      const avg = (f: (r: RunResult) => number) => rs.reduce((s, r) => s + f(r), 0) / rs.length;
      const avgInr = avg((r) => r.inr);
      return {
        label: m.label,
        id: m.id,
        runs: rs.length,
        ok: rs.filter((r) => r.success).length,
        valid: rs.filter((r) => r.schemaValid).length,
        avgMs: avg((r) => r.ms),
        worstMs: Math.max(...rs.map((r) => r.ms)),
        avgIn: avg((r) => r.inTokens),
        avgOut: avg((r) => r.outTokens),
        avgInr,
        yearInr: avgInr * UPLOADS_PER_YEAR,
      };
    })
    .filter((s): s is Summary => s !== null);
}

const pct = (a: number, b: number) => `${Math.round((a / b) * 100)}% (${a}/${b})`;
const sec = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const int = (n: number) => Math.round(n).toLocaleString("en-IN");
const rupees = (n: number, d = 2) => `₹${n.toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d })}`;

const SUMMARY_HEAD = ["Model", "Success", "Schema valid", "Avg time", "Worst time", "Avg input tok", "Avg output tok", "Avg ₹ / upload", `₹ / year (${int(UPLOADS_PER_YEAR)} uploads)`];
const summaryRow = (s: Summary) => [
  s.label,
  pct(s.ok, s.runs),
  pct(s.valid, s.runs),
  sec(s.avgMs),
  sec(s.worstMs),
  int(s.avgIn),
  int(s.avgOut),
  rupees(s.avgInr, 3),
  rupees(s.yearInr, 0),
];

const NOTES = [
  `Every run is one upload through lib/extract.ts (external template): analysis call + extraction call, plus the repair call or the fallback retry when the pipeline needs them; all LLM_MODEL_* set to the model.`,
  `Averages and worst time are over all runs, failures included (a failed upload still takes time and tokens). Tokens are the sum over the upload's LLM calls as the gateway reports them (output includes reasoning tokens).`,
  `₹ at ₹${INR_PER_USD} = $1. Prices per 1M tokens in/out: ${[...MODELS, HAIKU].map((m) => `${m.label} $${m.inPrice}/$${m.outPrice}`).join(", ")}.`,
  `"Schema valid" = the final profile passes the app's external-template schema with no issues left for the user to fill (missing required content counts as invalid).`,
];

function summaryMarkdown(sums: Summary[], when: string): string {
  const line = (cells: string[]) => `| ${cells.join(" | ")} |`;
  return [
    `# Resume extraction: model comparison`,
    ``,
    `${when}. ${sums[0]?.runs ?? 0} resumes per model, external template, ${setup()}.`,
    ``,
    line(SUMMARY_HEAD),
    line(SUMMARY_HEAD.map(() => "---")),
    ...sums.map((s) => line(summaryRow(s))),
    ``,
    ...NOTES.map((n) => `- ${n}`),
    ``,
  ].join("\n");
}

/** Settings that change the outcome: reasoning effort (extraction call; the analysis call always asks for low) and the timeout. */
const setup = () => {
  const cfg = getServerConfig();
  return `LLM_REASONING_EFFORT=${cfg.reasoningEffort} (extraction pass; analysis pass always low), upload timeout ${cfg.extractTimeoutMs / 1000} s`;
};

/* ---------- report ---------- */

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const norm = (s: string) => s.toLowerCase().replace(/[\s ]+/g, " ").replace(/[.,;:·•\-–—'"()]/g, "").trim();

type Val = string | string[] | undefined;
interface Row {
  label: string;
  values: Val[]; // one per model (undefined = model failed / entry missing)
  group?: boolean;
}

const asStr = (v: unknown): string => (typeof v === "string" ? v : v == null ? "" : String(v));
const asList = (v: unknown): string[] => (Array.isArray(v) ? v.map(asStr) : []);
const rec = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});

function rowsFor(datas: (Record<string, unknown> | undefined)[]): Row[] {
  const rows: Row[] = [];
  const scalar = (label: string, key: string) => rows.push({ label, values: datas.map((d) => (d ? asStr(d[key]) : undefined)) });
  const list = (label: string, key: string) => rows.push({ label, values: datas.map((d) => (d ? asList(d[key]) : undefined)) });
  scalar("Name", "name");
  scalar("Role", "jobTitle");
  scalar("Experience", "experienceSummary");
  scalar("Specialization", "specialization");
  scalar("Overview", "overview");
  const edu = (d: Record<string, unknown> | undefined) => (d ? (d.education as unknown[] | undefined) ?? [] : undefined);
  rows.push({ label: "Education", values: datas.map((d) => edu(d)?.map((e) => `${asStr(rec(e).qualification)} (${asStr(rec(e).year)})`)) });

  const entries = (key: string, title: string, fields: [string, string, "s" | "l"][]) => {
    const arrs = datas.map((d) => (d ? ((d[key] as unknown[] | undefined) ?? []) : undefined));
    rows.push({ label: `${title}s: count`, values: arrs.map((a) => (a ? String(a.length) : undefined)), group: true });
    const n = Math.max(0, ...arrs.map((a) => a?.length ?? 0));
    for (let i = 0; i < n; i++) {
      for (const [f, fl, kind] of fields) {
        rows.push({
          label: `${title} ${i + 1} · ${fl}`,
          values: arrs.map((a) => {
            if (!a) return undefined;
            const e = a[i];
            if (e === undefined) return kind === "l" ? [] : "";
            return kind === "l" ? asList(rec(e)[f]) : asStr(rec(e)[f]);
          }),
        });
      }
    }
  };
  entries("experience", "Employer", [
    ["company", "company", "s"],
    ["position", "position", "s"],
    ["duration", "duration", "s"],
    ["highlights", "highlights", "l"],
  ]);
  entries("projects", "Project", [
    ["client", "name / client", "s"],
    ["role", "role", "s"],
    ["duration", "duration", "s"],
    ["teamSize", "team size", "s"],
    ["description", "description", "s"],
    ["responsibilities", "responsibilities", "l"],
  ]);
  list("Skills", "skills");
  list("Tools", "tools");
  list("Certifications", "certifications");
  list("Achievements", "achievements");
  return rows;
}

/** True when the models that produced output disagree on this value (lists compared as sets, text after normalising). */
function disagree(values: Val[]): boolean {
  const present = values.filter((v) => v !== undefined);
  if (present.length < 2) return false;
  const key = (v: Val) => (Array.isArray(v) ? [...new Set(v.map(norm).filter(Boolean))].sort().join("\u0001") : norm(v ?? ""));
  return new Set(present.map(key)).size > 1;
}

function cell(v: Val, others: Val[]): string {
  if (v === undefined) return `<td class="na">—</td>`;
  if (Array.isArray(v)) {
    if (!v.length) return `<td class="empty">(none)</td>`;
    // mark list items that not every other successful model has
    const sets = others.filter(Array.isArray).map((o) => new Set((o as string[]).map(norm)));
    return `<td><ul>${v.map((x) => `<li${sets.some((s) => !s.has(norm(x))) ? ' class="uniq"' : ""}>${esc(x)}</li>`).join("")}</ul></td>`;
  }
  return v.trim() ? `<td>${esc(v)}</td>` : `<td class="empty">(empty)</td>`;
}

function reportHtml(results: RunResult[], specs: ModelSpec[], sums: Summary[], when: string): string {
  const resumes = [...new Set(results.map((r) => r.resume))].sort();
  const used = specs.filter((m) => results.some((r) => r.model === m.id));
  const head = `<tr><th>Field</th>${used.map((m) => `<th>${esc(m.label)}</th>`).join("")}</tr>`;

  const sections = resumes.map((file, idx) => {
    const runs = used.map((m) => results.find((r) => r.resume === file && r.model === m.id));
    const status = `<tr class="meta"><td>Run</td>${runs
      .map((r) =>
        !r
          ? `<td class="na">not run</td>`
          : `<td>${r.success ? (r.schemaValid ? "✅ valid" : "⚠️ ok, schema issues") : "❌ failed"} · ${sec(r.ms)} · ${int(r.inTokens)} in / ${int(r.outTokens)} out · ${rupees(r.inr, 3)} · ${r.llmCalls} calls${
              r.error ? `<div class="err">${esc(r.error)}</div>` : ""
            }${!r.success ? `<div class="iss">${r.callLog.map(esc).join("<br>")}</div>` : ""}${r.issues.length ? `<div class="iss">${r.issues.map(esc).join("<br>")}</div>` : ""}</td>`,
      )
      .join("")}</tr>`;
    const rows = rowsFor(runs.map((r) => (r?.success ? rec(r.data) : undefined)));
    const diffCount = rows.filter((r) => disagree(r.values)).length;
    const body = rows
      .map((row) => {
        const d = disagree(row.values);
        return `<tr class="${d ? "diff" : ""}${row.group ? " grp" : ""}"><th>${esc(row.label)}</th>${row.values
          .map((v, i) => cell(v, row.values.filter((_, j) => j !== i && row.values[j] !== undefined)))
          .join("")}</tr>`;
      })
      .join("");
    return `<details${idx === 0 ? " open" : ""}><summary><b>${idx + 1}. ${esc(file)}</b> <span class="muted">${diffCount} field${diffCount === 1 ? "" : "s"} differ · ${runs.filter((r) => r?.success).length}/${used.length} succeeded</span></summary><table class="cmp"><colgroup><col class="lbl">${used.map(() => "<col>").join("")}</colgroup><thead>${head}</thead><tbody>${status}${body}</tbody></table></details>`;
  });

  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Resume extraction: model comparison</title>
<style>
body{font:14px/1.45 system-ui,sans-serif;margin:24px;color:#1b1f24;max-width:1800px}
h1{font-size:22px;margin:0 0 4px}h2{font-size:17px;margin:28px 0 8px}
.muted{color:#6a737d;font-weight:normal}
table{border-collapse:collapse;width:100%}
th,td{border:1px solid #d0d7de;padding:6px 8px;text-align:left;vertical-align:top}
thead th{background:#f6f8fa;position:sticky;top:0}
.sum td:not(:first-child),.sum th:not(:first-child){text-align:right;white-space:nowrap}
.cmp col.lbl{width:190px}.cmp tbody th{background:#fafbfc;font-weight:600;white-space:nowrap}
tr.diff td,tr.diff th{background:#fff4d6}
tr.grp th,tr.grp td{border-top:2px solid #8c959f}
tr.meta td{background:#f3f6fb;font-size:12.5px}
td.na{color:#9aa0a6;text-align:center}td.empty{color:#9aa0a6;font-style:italic}
li.uniq{background:#ffd8a8}
ul{margin:0;padding-left:18px}
.err{color:#b42318;margin-top:4px;word-break:break-word}.iss{color:#9a6700;margin-top:4px}
details{margin:10px 0;border:1px solid #d0d7de;border-radius:6px;padding:6px 10px}
summary{cursor:pointer;padding:4px 0}
ul.notes{color:#444}
.legend span{padding:1px 6px;margin-right:8px}
</style></head><body>
<h1>Resume extraction: model comparison</h1>
<div class="muted">${esc(when)} · ${resumes.length} resumes · external template · real pipeline (lib/extract.ts) · ${esc(setup())}</div>
<h2>Summary</h2>
<table class="sum"><thead><tr>${SUMMARY_HEAD.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${sums
    .map((s) => `<tr>${summaryRow(s).map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`)
    .join("")}</tbody></table>
<ul class="notes">${NOTES.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>
<h2>Per resume</h2>
<p class="legend"><span style="background:#fff4d6">field where models disagree</span><span style="background:#ffd8a8">list item not every other model has</span>Text compared ignoring case, spacing and punctuation; lists compared as sets; employers / projects aligned by position.</p>
${sections.join("\n")}
</body></html>`;
}

/* ---------- main ---------- */

function writeOutputs(results: RunResult[]) {
  const specs = [...MODELS, HAIKU];
  const sums = summarise(results, specs);
  const when = `Generated ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`;
  writeFileSync(path.join(OUT_DIR, "report.html"), reportHtml(results, specs, sums, when));
  writeFileSync(path.join(OUT_DIR, "summary.md"), summaryMarkdown(sums, when));
  return sums;
}

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  if (flag("--report-only")) {
    const results = JSON.parse(readFileSync(RESULTS, "utf8")) as RunResult[];
    writeOutputs(results);
    console.log(readFileSync(path.join(OUT_DIR, "summary.md"), "utf8"));
    return;
  }
  if (!existsSync(RESUME_DIR)) throw new Error("eval/resumes/ not found");
  const files = readdirSync(RESUME_DIR)
    .filter((f) => f.toLowerCase().endsWith(".pdf"))
    .sort()
    .slice(0, limit);
  console.log(`${files.length} resumes × ${models.length} models: ${models.map((m) => m.label).join(", ")}`);

  const results: RunResult[] = [];
  for (const m of models) {
    for (const [i, f] of files.entries()) {
      const r = await runOne(f, m);
      results.push(r);
      writeFileSync(RESULTS, JSON.stringify(results, null, 1));
      // resume number only: file names can carry the candidate's name
      if (!r.success) console.log(`    calls: ${r.callLog.join(" ; ")}`);
      console.log(
        `${m.label.padEnd(20)} resume ${String(i + 1).padStart(2)}/${files.length}  ${r.success ? (r.schemaValid ? "valid " : "issues") : "FAILED"}  ${sec(r.ms).padStart(7)}  ${int(r.inTokens)} in / ${int(r.outTokens)} out  ${rupees(r.inr, 3)}${r.error ? `  ${r.error.split(" | ")[0]}` : ""}${r.issues.length ? `  (${r.issues.length} issues)` : ""}`,
      );
    }
  }
  writeOutputs(results);
  console.log(`\n${readFileSync(path.join(OUT_DIR, "summary.md"), "utf8")}`);
  console.log(`Report: ${path.join(OUT_DIR, "report.html")}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? `${e.name}: ${e.message}` : e);
  process.exit(1);
});
