// UK profile assessment: compares one student's profile with each university's criteria
// (the numbers read from the partner sheet, with admin fixes merged in).
// Pure functions, run in the browser so changes to the profile re-check instantly.
//
// Each check says why, in words a counsellor can read out to the student.
// Anything the sheet doesn't state clearly is "check", never silently "ok".
import { gradeToGpa, percentToGpa, type Rules } from "./rules";

export type StudyLevel = "UG" | "PG";
export type TestType = "NONE" | "IELTS" | "PTE";

export interface Profile {
  level: StudyLevel;
  /** UG: Grade 12 (NEB) */
  twelfthGpa?: number | null;
  twelfthPercent?: number | null;
  /** Grade letter or GPA, e.g. "B+" or "3.2" */
  mathsGrade?: string | null;
  /** 12th-grade English, for no-IELTS routes (UG and PG) */
  englishGrade?: string | null;
  /** PG: bachelor's */
  bachelorYears?: 3 | 4 | null;
  bachelorPercent?: number | null;
  bachelorCgpa?: number | null;
  /** PG: can get a Medium of Instruction letter from their university */
  hasMoi?: boolean;
  test: TestType;
  testOverall?: number | null;
  testBand?: number | null;
  gapYears?: number | null;
  /** Max tuition per year in GBP */
  budget?: number | null;
  /** Subjects the student wants, e.g. "Business, Computing" */
  interest?: string | null;
}

/** Split "Business, Computing / data science" into search terms */
export function interestTerms(q: string | null | undefined): string[] {
  if (!q) return [];
  return [...new Set(q.split(/[,/;]+|\s+or\s+/i).map((t) => t.trim().toLowerCase()).filter((t) => t.length >= 2))].slice(0, 6);
}

export type CheckState = "ok" | "cond" | "no" | "check";
export interface Check { state: CheckState; label: string; text: string }
export type Status = "ok" | "cond" | "no" | "check" | "closed";

export interface ProgramInput {
  id: string; column: string; level: string; closed: boolean;
  rules: Rules;
  /** Sheet text couldn't be fully read and an admin hasn't checked it yet */
  unreviewed: boolean;
}
export interface ProgramResult {
  programId: string; column: string; level: string;
  status: Status; checks: Check[];
  /** true when the student can skip IELTS/PTE here */
  noTest: boolean;
  fee: { min?: number; max?: number };
}

const RANK: Record<Status, number> = { ok: 0, cond: 1, check: 2, no: 3, closed: 4 };
export const statusRank = (s: Status) => RANK[s];

/** Which sheet columns count for each study level, best entry first */
export const LEVELS_FOR: Record<StudyLevel, string[]> = {
  UG: ["UG", "IYO", "FOUNDATION"],
  PG: ["PG", "PRE_MASTERS"],
};
const PATHWAY_LABEL: Record<string, string> = { IYO: "International Year One", FOUNDATION: "Foundation", PRE_MASTERS: "Pre-masters" };

/** "B+" -> 3.2, "3.2" -> 3.2, "72%" -> 3.2 (NEB) */
export function gradeValue(g: string | null | undefined): number | null {
  if (!g) return null;
  const s = g.trim().toUpperCase();
  const letter = gradeToGpa(s);
  if (letter !== null) return letter;
  const pct = s.match(/^(\d{2,3})\s*%$/);
  if (pct) return percentToGpa(Number(pct[1]));
  const n = Number(s);
  return Number.isFinite(n) && n > 0 && n <= 4 ? n : null;
}

const gbp = (n: number) => `£${Math.round(n).toLocaleString("en-GB")}`;
const fmt = (n: number) => String(Math.round(n * 100) / 100);

function academicSchool(p: Profile, r: Rules, level: string): Check {
  const a = r.academic;
  const gpa = p.twelfthGpa ?? null;
  const pct = p.twelfthPercent ?? null;
  const hasRule = a.gpaMin !== undefined || a.percentMin !== undefined;
  if (!hasRule) return { state: "check", label: "Academic:", text: "Sheet doesn't give a clear 12th-grade minimum. Check the criteria." };
  if (gpa == null && pct == null) return { state: "check", label: "Academic:", text: "Enter the 12th-grade GPA or %." };

  // A pathway with a GPA range (e.g. year one for 2.4–2.79) is only for students in that range
  if (a.gpaMax !== undefined && gpa != null && gpa > a.gpaMax) {
    return { state: "no", label: "Academic:", text: `${PATHWAY_LABEL[level] ?? "This route"} is for GPA ${fmt(a.gpaMin ?? 0)}–${fmt(a.gpaMax)}. Has ${fmt(gpa)}, direct entry fits better.` };
  }
  const needs: string[] = [];
  if (a.gpaMin !== undefined) needs.push(`GPA ${fmt(a.gpaMin)}`);
  if (a.percentMin !== undefined) needs.push(`${a.percentMin}%`);
  const has = gpa != null ? `GPA ${fmt(gpa)}` : `${pct}%`;
  // Either measure is enough ("GPA 2.8 or 60%"); a % compared with a GPA rule uses the NEB band
  const meetsGpa = a.gpaMin !== undefined && (gpa != null ? gpa >= a.gpaMin : pct != null && percentToGpa(pct) >= a.gpaMin);
  const meetsPct = a.percentMin !== undefined && pct != null && pct >= a.percentMin;
  let state: CheckState = meetsGpa || meetsPct ? "ok" : "no";
  let text = `Needs ${needs.join(" or ")}. Has ${has}.`;
  // Only a % rule and only a GPA entered: don't guess the %, ask for it
  if (state === "no" && a.gpaMin === undefined && pct == null) {
    return { state: "cond", label: "Academic:", text: `Needs ${a.percentMin}%. Enter the 12th-grade % to confirm.` };
  }

  if (state === "ok" && a.mathsGpaMin !== undefined) {
    const m = gradeValue(p.mathsGrade);
    if (m == null) { state = "cond"; text += ` Maths needs ${fmt(a.mathsGpaMin)}: enter the Maths grade.`; }
    else if (m < a.mathsGpaMin) { state = "no"; text = `Maths needs ${fmt(a.mathsGpaMin)}. Has ${fmt(m)}.`; }
    else text += ` Maths ${fmt(m)} meets ${fmt(a.mathsGpaMin)}.`;
  }
  return { state, label: "Academic:", text };
}

function academicBachelor(p: Profile, r: Rules, level: string): Check {
  const a = r.academic;
  const years = p.bachelorYears ?? 4;
  const pct = p.bachelorPercent ?? null;
  const cgpa = p.bachelorCgpa ?? null;
  if (a.anyPercent) return { state: "ok", label: "Academic:", text: "Any bachelor's result accepted." };
  if (pct == null && cgpa == null) return { state: "check", label: "Academic:", text: "Enter the bachelor's % or CGPA." };

  // Pre-masters "below 55%" is only for students under that mark
  if (a.bachelorPercentMax !== undefined) {
    if (pct == null) return { state: "check", label: "Academic:", text: `${PATHWAY_LABEL[level] ?? "This route"} is for below ${a.bachelorPercentMax}%. Enter the %.` };
    return pct < a.bachelorPercentMax
      ? { state: "ok", label: "Academic:", text: `For degrees below ${a.bachelorPercentMax}%. Has ${pct}%.` }
      : { state: "no", label: "Academic:", text: `Only for below ${a.bachelorPercentMax}%. Has ${pct}%, direct master's fits better.` };
  }
  if (years === 3 && a.threeYearAccepted === false) {
    return { state: "no", label: "Academic:", text: "Only 4-year bachelor's degrees are listed." };
  }
  const minPct = years === 3 ? a.bachelor3yrPercentMin ?? a.bachelor4yrPercentMin : a.bachelor4yrPercentMin ?? a.bachelor3yrPercentMin;
  const minGpa = a.bachelorGpaMin;
  if (minPct === undefined && minGpa === undefined) return { state: "check", label: "Academic:", text: "Sheet doesn't give a clear bachelor's minimum. Check the criteria." };

  const needs = [minPct !== undefined ? `${minPct}%` : null, minGpa !== undefined ? `CGPA ${fmt(minGpa)}` : null].filter(Boolean).join(" or ");
  const has = [pct != null ? `${pct}%` : null, cgpa != null ? `CGPA ${fmt(cgpa)}` : null].filter(Boolean).join(" / ");
  const meets = (minPct !== undefined && pct != null && pct >= minPct) || (minGpa !== undefined && cgpa != null && cgpa >= minGpa);
  if (meets) return { state: "ok", label: "Academic:", text: `${years}-year degree needs ${needs}. Has ${has}.` };
  // Short on % but the university also accepts a CGPA we don't have yet
  if (minGpa !== undefined && cgpa == null && pct != null) {
    return { state: "cond", label: "Academic:", text: `Needs ${needs}. Has ${pct}%: check the CGPA.` };
  }
  return { state: "no", label: "Academic:", text: `${years}-year degree needs ${needs}. Has ${has}.` };
}

function english(p: Profile, r: Rules): { check: Check; noTest: boolean } {
  const e = r.english;
  const w = r.waiver;
  const eng = gradeValue(p.englishGrade);
  // No-IELTS route: 12th English grade, or MOI for master's
  let waiverOk = false;
  let waiverText = "";
  if (w.available) {
    if (w.englishGpaMin !== undefined && eng != null && eng >= w.englishGpaMin) { waiverOk = true; waiverText = `12th English ${fmt(eng)} meets ${fmt(w.englishGpaMin)}.`; }
    else if (p.level === "PG" && w.moi && p.hasMoi) { waiverOk = true; waiverText = "MOI letter accepted."; }
  }
  const needIelts = e.ielts ? `IELTS ${fmt(e.ielts.overall)}${e.ielts.band != null ? ` / ${fmt(e.ielts.band)}` : ""}` : null;
  const needPte = e.pte ? `PTE ${e.pte.overall}${e.pte.band != null ? ` / ${e.pte.band}` : ""}` : null;
  const needs = [needIelts, needPte].filter(Boolean).join(" or ");
  const varies = e.varies ? " Some courses ask for more." : "";

  if (p.test !== "NONE" && p.testOverall != null) {
    const req = p.test === "IELTS" ? e.ielts : e.pte;
    const has = `${p.test} ${fmt(p.testOverall)}${p.testBand != null ? ` / ${fmt(p.testBand)}` : ""}`;
    if (!req) {
      if (waiverOk) return { check: { state: "ok", label: "No IELTS:", text: waiverText }, noTest: true };
      return { check: { state: "check", label: "English:", text: `Sheet doesn't give a ${p.test} score${needs ? `; it lists ${needs}` : ""}.` }, noTest: false };
    }
    const bandOk = req.band == null || p.testBand == null || p.testBand >= req.band;
    if (p.testOverall >= req.overall && bandOk) {
      return { check: { state: e.varies ? "cond" : "ok", label: "English:", text: `${needs} needed. Has ${has}.${varies}` }, noTest: waiverOk };
    }
    if (waiverOk) return { check: { state: "ok", label: "No IELTS:", text: `${waiverText} (Score ${has} is below ${needs}.)` }, noTest: true };
    return { check: { state: "cond", label: "English:", text: `Needs ${needs}. Has ${has}: retake needed.` }, noTest: false };
  }

  if (waiverOk) return { check: { state: "ok", label: "No IELTS:", text: waiverText }, noTest: true };
  if (e.freeTest) return { check: { state: "cond", label: "English:", text: `No test yet. The university offers a free English test${needs ? `, or ${needs}` : ""}.` }, noTest: false };
  if (w.available && w.englishGpaMin !== undefined && eng == null) {
    return { check: { state: "cond", label: "English:", text: `No test yet. 12th English ${fmt(w.englishGpaMin)}+ skips IELTS: enter the grade. Or ${needs || "a test"}.` }, noTest: false };
  }
  if (w.available === false) return { check: { state: "cond", label: "English:", text: `No waiver. Needs ${needs || "an English test"}.` }, noTest: false };
  return { check: { state: "cond", label: "English:", text: needs ? `No test yet. Needs ${needs}.${varies}` : "No test yet. Check the English rule." }, noTest: false };
}

/** Assess one criteria column */
export function assessProgram(p: Profile, prog: ProgramInput, intakeClosed: boolean): ProgramResult {
  const r = prog.rules;
  const checks: Check[] = [];
  const school = p.level === "UG";
  const academic = school ? academicSchool(p, r, prog.level) : academicBachelor(p, r, prog.level);
  if (prog.unreviewed && academic.state !== "no") {
    academic.state = academic.state === "ok" ? "cond" : academic.state;
    academic.text += " (Sheet rule not yet checked by admin.)";
  }
  checks.push(academic);
  const eng = english(p, r);
  checks.push(eng.check);

  if (p.budget != null && r.fee.min !== undefined) {
    checks.push(r.fee.min <= p.budget
      ? { state: "ok", label: "Budget:", text: `From ${gbp(r.fee.min)}, within ${gbp(p.budget)}.` }
      : { state: "cond", label: "Budget:", text: `From ${gbp(r.fee.min)}, ${gbp(r.fee.min - p.budget)} over ${gbp(p.budget)}.` });
  }
  if (p.gapYears != null && p.gapYears > 0) {
    if (r.gap.maxYears !== undefined) {
      checks.push(p.gapYears <= r.gap.maxYears
        ? { state: "ok", label: "Gap:", text: `Up to ${r.gap.maxYears} years accepted. Has ${p.gapYears}.` }
        : { state: "cond", label: "Gap:", text: `Up to ${r.gap.maxYears} years accepted. Has ${p.gapYears}: needs a strong explanation.` });
    } else if (r.gap.fromYear !== undefined) {
      const passed = new Date().getFullYear() - p.gapYears;
      checks.push(passed >= r.gap.fromYear
        ? { state: "ok", label: "Gap:", text: `Pass-out from ${r.gap.fromYear} accepted.` }
        : { state: "cond", label: "Gap:", text: `Pass-out from ${r.gap.fromYear} accepted. Passed around ${passed}.` });
    }
  }

  let status: Status;
  if (prog.closed || intakeClosed) status = "closed";
  else if (checks.some((c) => c.state === "no")) status = "no";
  else if (academic.state === "check") status = "check";
  else if (checks.some((c) => c.state === "cond" || c.state === "check")) status = "cond";
  else status = "ok";

  return { programId: prog.id, column: prog.column, level: prog.level, status, checks, noTest: eng.noTest, fee: r.fee };
}

export interface UniversityResult {
  /** The best entry route for this student */
  best: ProgramResult;
  /** Other routes at the same university (pathways, second PG column…), best first */
  others: ProgramResult[];
}

/** Assess every relevant column of one university; null when it has nothing at this level */
export function assessUniversity(p: Profile, programs: ProgramInput[], intakeClosed: boolean): UniversityResult | null {
  const wanted = LEVELS_FOR[p.level];
  const rel = programs.filter((x) => wanted.includes(x.level));
  if (!rel.length) return null;
  const results = rel
    .map((x) => assessProgram(p, x, intakeClosed))
    .sort((a, b) => RANK[a.status] - RANK[b.status] || wanted.indexOf(a.level) - wanted.indexOf(b.level));
  return { best: results[0], others: results.slice(1) };
}

// ── Deadlines ──────────────────────────────────────────────────────────────────
export interface Deadline { label: string; date: string | null; text: string }

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
/** "Application Deadline: Friday, 24 July 2026" -> "2026-07-24" */
function dateInText(t: string): string | null {
  const iso = (y: string, m: number, d: string) => `${y}-${String(m).padStart(2, "0")}-${d.padStart(2, "0")}`;
  const a = t.match(/(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?\s+(20\d\d)/i);
  if (a) return iso(a[3], MONTHS[a[2].toLowerCase()], a[1]);
  const b = t.match(/(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(20\d\d)/i);
  if (b) return iso(b[3], MONTHS[b[1].toLowerCase()], b[2]);
  return null;
}
const shortDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** The application deadline for this intake: the latest dated "application" entry (an extension wins) */
export function applicationDeadline(deadlines: Deadline[] | null | undefined): string | null {
  let best: string | null = null;
  for (const d of deadlines ?? []) {
    const words = `${d.label} ${d.text}`;
    if (!/application/i.test(words)) continue;
    const date = d.date ?? dateInText(d.text) ?? dateInText(d.label);
    if (date && (!best || date > best)) best = date;
  }
  return best;
}

/** Days from today (YYYY-MM-DD) to a deadline; negative once passed */
function daysUntil(iso: string, today: string): number {
  return Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
}

/**
 * Adds a deadline line to the best route when the application deadline has passed or is
 * within two weeks. A passed deadline makes an eligible result conditional (late
 * applications are sometimes open) and `late` sorts the university lower.
 */
export function withDeadline(r: UniversityResult, deadlines: Deadline[] | null | undefined, today: string): UniversityResult & { late: boolean; deadline: string | null } {
  const dl = applicationDeadline(deadlines);
  if (!dl || r.best.status === "closed" || r.best.status === "no") return { ...r, late: false, deadline: dl };
  const days = daysUntil(dl, today);
  if (days < 0) {
    const best = {
      ...r.best,
      status: r.best.status === "ok" ? ("cond" as Status) : r.best.status,
      checks: [...r.best.checks, { state: "cond" as CheckState, label: "Deadline:", text: `Application deadline passed on ${shortDate(dl)}. Ask the university whether late applications are open.` }],
    };
    return { best, others: r.others, late: true, deadline: dl };
  }
  if (days <= 14) {
    const best = {
      ...r.best,
      checks: [...r.best.checks, { state: "cond" as CheckState, label: "Deadline:", text: `Apply by ${shortDate(dl)} (${days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`}).` }],
    };
    return { best, others: r.others, late: false, deadline: dl };
  }
  return { ...r, late: false, deadline: dl };
}

// ── What would change the result ───────────────────────────────────────────────
export interface UniversityInput { programs: ProgramInput[]; closed: boolean; deadlines: Deadline[] | null }
export interface Lever { key: string; label: string; patch: Partial<Profile>; gain: number }

function eligibleCount(p: Profile, unis: UniversityInput[], today: string): number {
  let n = 0;
  for (const u of unis) {
    const r = assessUniversity(p, u.programs, u.closed);
    if (r && withDeadline(r, u.deadlines, today).best.status === "ok") n++;
  }
  return n;
}

/**
 * Small, realistic changes the student can make, and how many more universities each would
 * make fully eligible: a better English score, a slightly bigger budget, an MOI letter,
 * entering the 12th English grade. Only changes that help are returned, biggest first.
 */
export function whatIf(p: Profile, unis: UniversityInput[], today: string): Lever[] {
  const base = eligibleCount(p, unis, today);
  const options: Omit<Lever, "gain">[] = [];
  const step = (v: number, s: number, max: number) => Math.min(max, Math.round((v + s) * 2) / 2);
  if (p.test === "NONE") {
    options.push({ key: "ielts", label: "IELTS 6.0 (5.5 each band)", patch: { test: "IELTS", testOverall: 6, testBand: 5.5 } });
  } else if (p.test === "IELTS" && p.testOverall != null) {
    const o = step(p.testOverall, 0.5, 9), b = step(p.testBand ?? p.testOverall - 0.5, 0.5, 9);
    if (o > p.testOverall) options.push({ key: "ielts", label: `IELTS ${o.toFixed(1)} (${b.toFixed(1)} each band)`, patch: { testOverall: o, testBand: b } });
  } else if (p.test === "PTE" && p.testOverall != null) {
    const o = Math.min(90, p.testOverall + 6), b = Math.min(90, (p.testBand ?? p.testOverall) + 6);
    options.push({ key: "pte", label: `PTE ${o} (${b} each band)`, patch: { testOverall: o, testBand: b } });
  }
  if (p.budget != null) options.push({ key: "budget", label: `Budget £${(p.budget + 2000).toLocaleString("en-GB")}`, patch: { budget: p.budget + 2000 } });
  if (p.level === "PG" && !p.hasMoi) options.push({ key: "moi", label: "An MOI letter from their university", patch: { hasMoi: true } });
  if (!p.englishGrade) options.push({ key: "english", label: "12th English grade B+ (if they have it)", patch: { englishGrade: "B+" } });

  return options
    .map((o) => ({ ...o, gain: eligibleCount({ ...p, ...o.patch }, unis, today) - base }))
    .filter((o) => o.gain > 0)
    .sort((a, b) => b.gain - a.gain)
    .slice(0, 4);
}

export const STATUS_LABEL: Record<Status, string> = {
  ok: "Eligible",
  cond: "Eligible with a condition",
  check: "Check manually",
  no: "Not eligible",
  closed: "Closed for this intake",
};
export const PATHWAY_NAMES = PATHWAY_LABEL;
