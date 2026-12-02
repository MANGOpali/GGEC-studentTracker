// Reads the partner sheet's criteria text into numbers the assessment can compare against.
// Conservative by design: anything it cannot read confidently goes in `review` so an admin
// checks it, and the assessment treats unreadable rules as "check manually", never "eligible".
// Pure functions, safe for client and server.

import type { ProgramLevel } from "./parseWorkbook";

// ── NEB grading (Nepal, Grade 11–12) ───────────────────────────────────────────
export const NEB_GRADES: Record<string, number> = { "A+": 4.0, A: 3.6, "B+": 3.2, B: 2.8, "C+": 2.4, C: 2.0, D: 1.6 };
export function gradeToGpa(grade: string): number | null {
  return NEB_GRADES[grade.trim().toUpperCase()] ?? null;
}
/** NEB band for a percentage: 90+ A+, 80+ A, 70+ B+, 60+ B, 50+ C+, 40+ C, 35+ D */
export function percentToGpa(p: number): number {
  if (p >= 90) return 4.0;
  if (p >= 80) return 3.6;
  if (p >= 70) return 3.2;
  if (p >= 60) return 2.8;
  if (p >= 50) return 2.4;
  if (p >= 40) return 2.0;
  if (p >= 35) return 1.6;
  return 0;
}

// ── Shapes ─────────────────────────────────────────────────────────────────────
export interface TestScore { overall: number; band: number | null }
export interface Rules {
  academic: {
    /** Grade 12 (for UG, foundation, year one) */
    gpaMin?: number; gpaMax?: number; percentMin?: number; percentMax?: number;
    /** 12th Maths minimum as GPA (10th Maths accepted when no Maths in 12th) */
    mathsGpaMin?: number;
    /** Bachelor's (for PG, pre-masters) */
    bachelor4yrPercentMin?: number; bachelor3yrPercentMin?: number; bachelorPercentMax?: number;
    bachelorGpaMin?: number;
    /** false when only 4-year degrees are listed */
    threeYearAccepted?: boolean;
    anyPercent?: boolean;
  };
  english: { ielts?: TestScore; pte?: TestScore; duolingo?: number; varies?: boolean; freeTest?: boolean };
  waiver: {
    /** null = the sheet doesn't say */
    available: boolean | null;
    /** 12th Grade English minimum, as NEB GPA */
    englishGpaMin?: number;
    moi?: boolean; ukDegree?: boolean;
    fromYear?: number; maxYearsOld?: number;
  };
  gap: { maxYears?: number; fromYear?: number; considered?: boolean };
  fee: { min?: number; max?: number };
  scholarshipMax?: number;
}
export interface ReadResult { rules: Rules; review: string[] }

export type ProgramTexts = Partial<Record<"academic" | "english" | "waiver" | "fee" | "scholarship" | "gap" | "cas", string>>;

// ── Helpers ────────────────────────────────────────────────────────────────────
const norm = (s: string) => s.replace(/[’‘]/g, "'").replace(/[–—]/g, "-").replace(/\s*\n\s*/g, " / ").replace(/\s+/g, " ").trim();
const SCHOOL_LEVELS: ProgramLevel[] = ["UG", "FOUNDATION", "IYO"];
const num = (s: string | undefined) => (s === undefined ? undefined : Number(s));

function gpaIn(s: string): number | undefined {
  const m = s.match(/C?GPA\s*(?:of\s*)?[:\-]?\s*"?(\d\.\d{1,2}|\d)(?!\d)/i) ?? s.match(/(\d\.\d{1,2})\s*(?:C?GPA)/i) ?? s.match(/(\d\.\d{1,2})\s*\/\s*\d{2}\s*%/);
  const v = num(m?.[1]);
  return v !== undefined && v >= 1 && v <= 4 ? v : undefined;
}
function percentIn(s: string): number | undefined {
  const m = s.match(/(\d{2})(?:\.\d+)?\s*%/);
  return num(m?.[1]);
}
function letterGpaIn(s: string): number | undefined {
  const m = s.match(/(?:^|[\s/(:"])(A\+|A|B\+|B|C\+|C)(?=$|[\s/),"]|\s*or)/);
  return m ? gradeToGpa(m[1]) ?? undefined : undefined;
}

// ── Academic ───────────────────────────────────────────────────────────────────
function readSchool(text: string, r: Rules, review: string[]) {
  const t = norm(text);
  const mathIdx = t.search(/math/i);
  const main = (mathIdx >= 0 ? t.slice(0, mathIdx) : t).replace(/\b10th\b.*$/i, "");
  const range = main.match(/GPA\s*:?\s*(\d\.\d{1,2})\s*(?:to|-)\s*(\d\.\d{1,2})/i);
  if (range) { r.academic.gpaMin = Number(range[1]); r.academic.gpaMax = Number(range[2]); }
  else {
    const g = gpaIn(main) ?? main.match(/(?:12th|grade)[^/]*?:\s*(\d\.\d{1,2})(?!\d|\s*%)/i)?.[1];
    if (g !== undefined) r.academic.gpaMin = Number(g);
  }
  const pr = main.match(/(\d{2})\s*-\s*(\d{2})\s*%/);
  if (pr) { r.academic.percentMin = Number(pr[1]); r.academic.percentMax = Number(pr[2]); }
  else { const p = percentIn(main); if (p !== undefined) r.academic.percentMin = p; }
  if (r.academic.gpaMin === undefined && r.academic.percentMin === undefined) {
    const l = letterGpaIn(main);
    if (l !== undefined) r.academic.gpaMin = l;
  }
  if (mathIdx >= 0) {
    const maths = t.slice(mathIdx, mathIdx + 60);
    const g = maths.match(/(\d\.\d)/)?.[1];
    const p = percentIn(maths);
    const l = letterGpaIn(maths);
    r.academic.mathsGpaMin = g ? Number(g) : p !== undefined ? percentToGpa(p) : l;
  }
  if (r.academic.gpaMin === undefined && r.academic.percentMin === undefined) review.push("Academic: no 12th-grade GPA or % found");
  if (/only for|physics|science background|research proposal|nursing licen/i.test(t)) review.push("Academic: has extra conditions for some courses");
}

function readBachelor(text: string, r: Rules, review: string[]) {
  const t = norm(text);
  const a = r.academic;
  if (/tribhuvan|purbanchal|pokhara|kathmandu university/i.test(t)) {
    const tu = t.match(/tribhuvan university[^0-9]{0,12}(\d{2})\s*%/i);
    if (tu) { a.bachelor4yrPercentMin = Number(tu[1]); }
    review.push("Academic: minimum depends on the Nepali university");
  }
  let ctx: (3 | 4)[] = [3, 4];
  let seen4 = a.bachelor4yrPercentMin !== undefined, seen3 = false, saw3 = false;
  for (const seg of t.split(" / ")) {
    if (/\b3\s*(?:or|\/|-\s*or)\s*4\b|3- or 4-|3\/4/i.test(seg)) { ctx = [3, 4]; saw3 = true; }
    else if (/\b4[\s-]*years?'?\b|\b4[\s-]*year/i.test(seg)) ctx = [4];
    else if (/\b3[\s-]*years?\b|\b3[\s-]*year/i.test(seg)) { ctx = [3]; saw3 = true; }
    if (/master'?s degree|mbbs|indian|hnd|level 5|term 2|for mba/i.test(seg) && (seen4 || seen3)) continue;
    if (/any\s*%/i.test(seg)) { a.anyPercent = true; seen4 = seen3 = true; continue; }
    const less = seg.match(/less than\s*(\d{2})\s*%/i);
    if (less) { a.bachelorPercentMax = Number(less[1]); seen4 = seen3 = true; continue; }
    const p = percentIn(seg);
    const g = gpaIn(seg);
    if (g !== undefined && a.bachelorGpaMin === undefined) a.bachelorGpaMin = g;
    if (p === undefined) continue;
    if (ctx.includes(4) && !seen4) { a.bachelor4yrPercentMin = p; seen4 = true; }
    if (ctx.includes(3) && !seen3) { a.bachelor3yrPercentMin = p; seen3 = true; }
  }
  if (!saw3 && /\b4[\s-]*years?|4-year/i.test(t) && !/\b3[\s-]*year/i.test(t)) { a.threeYearAccepted = false; delete a.bachelor3yrPercentMin; }
  if (a.bachelor4yrPercentMin === undefined && a.bachelorGpaMin === undefined && !a.anyPercent && a.bachelorPercentMax === undefined) {
    review.push(/2:2|division/i.test(t) ? "Academic: given as a UK class or division only" : "Academic: no bachelor's % or GPA found");
  }
  if (/work experience|experience certificate/i.test(t)) review.push("Academic: work experience needed for some routes");
}

// ── English ────────────────────────────────────────────────────────────────────
const TEST_WORDS = /\b(IELTS|PTE|DUOLINGO|DET|TOEFL|OXFORD|SELT|ESOL|OIETC|LANGUAGECERT|SKILLS? FOR ENGLISH|ELLT|CAMBRIDGE)\b/gi;
function testChunks(t: string, test: RegExp): string[] {
  const out: string[] = [];
  const marks = [...t.matchAll(TEST_WORDS)].map((m) => ({ i: m.index!, w: m[0] }));
  marks.forEach((m, k) => {
    if (!test.test(m.w)) return;
    // "(for IELTS 6)", "IELTS 6.5 equivalent" inside another test's line are references, not rules
    if (/(?:for|\(|to|equivalent)\s*$/i.test(t.slice(Math.max(0, m.i - 12), m.i))) return;
    const chunk = t.slice(m.i + m.w.length, marks[k + 1]?.i ?? t.length);
    if (/^\s*\d(?:\.\d)?\s*(?:equivalent|\))/i.test(chunk)) return;
    out.push(chunk);
  });
  return out;
}
function scorePairs(chunks: string[], re: RegExp, lo: number, hi: number): TestScore[] {
  const pairs: TestScore[] = [];
  for (const c of chunks) {
    const nums = [...c.matchAll(re)].map((m) => Number(m[0])).filter((n) => n >= lo && n <= hi);
    for (let i = 0; i < nums.length; i += 2) {
      const overall = nums[i];
      const band = nums[i + 1] !== undefined && nums[i + 1] <= overall ? nums[i + 1] : null;
      pairs.push({ overall, band });
      if (band === null) i--; // the next number starts a new pair
    }
  }
  return pairs;
}
function lowest(pairs: TestScore[]): TestScore | undefined {
  // Lowest overall; on a tie prefer the entry that states a band
  return pairs.slice().sort((a, b) => a.overall - b.overall || (a.band === null ? 1 : 0) - (b.band === null ? 1 : 0) || (a.band ?? 0) - (b.band ?? 0))[0];
}
function readEnglish(text: string, r: Rules, review: string[]) {
  const t = norm(text).replace(/\(\s*55\/51 will also be accepted\s*\)/i, "");
  const ielts = scorePairs(testChunks(t, /IELTS/i), /\d(?:\.\d)?/g, 4, 9);
  const pte = scorePairs(testChunks(t, /PTE/i), /\d{2}/g, 30, 90);
  const det = testChunks(t, /DUOLINGO|DET/i).flatMap((c) => [...c.matchAll(/\d{2,3}/g)].map((m) => Number(m[0]))).filter((n) => n >= 75 && n <= 160);
  if (ielts.length) r.english.ielts = lowest(ielts);
  if (pte.length) r.english.pte = lowest(pte);
  if (det.length) r.english.duolingo = det[0];
  const distinct = new Set(ielts.map((p) => p.overall));
  if (distinct.size > 1 || /depending|some courses|nursing\s*-|business courses|stem/i.test(t)) r.english.varies = true;
  if (/free .{0,20}test|internal test|QA english/i.test(t)) r.english.freeTest = true;
  if (!r.english.ielts && !r.english.pte) review.push("English: no IELTS or PTE score found");
}

function readWaiver(text: string, r: Rules, review: string[]) {
  const t = norm(text);
  // Rules for Indian boards don't apply to Nepali students
  const nepal = t.split(" / ").filter((s) => !/india|cbse|a level/i.test(s) || /nepal/i.test(s)).join(" / ");
  const w = r.waiver;
  if (/not accepted|not available|^n\/?a$|^no\b|ielts remains mandatory for all/i.test(nepal) && !/\d|\bB\b|MOI/i.test(nepal)) { w.available = false; return; }
  w.moi = /\bMOI\b|medium of instruction|^medium from/i.test(nepal) || undefined;
  w.ukDegree = /uk (affiliated )?degree|british degree|affiliated degree/i.test(nepal) || undefined;
  // "Tribhuvan University - 60% OR CGPA B": the waiver depends on the bachelor's result, not 12th English
  if (/(tribhuvan|purbanchal|pokhara|kathmandu)\s*university\s*[-:]\s*\d/i.test(nepal)) {
    w.moi = true;
    w.available = true;
    review.push("Waiver: depends on the bachelor's result at each Nepali university");
    return;
  }
  const opts: number[] = [];
  for (const m of nepal.matchAll(/(?:^|[\s/(:"])(A\+|A|B\+|B|C\+|C)(?=$|[\s/),"]|\s*(?:or|and|in|grade))/g)) { const g = gradeToGpa(m[1]); if (g) opts.push(g); }
  // Decimals ("2.8") anywhere; a whole number only when it is labelled as a GPA ("CGPA 3", "3 GPA")
  for (const m of nepal.matchAll(/(?<![\d.])([1-4]\.\d{1,2})(?![\d%])|C?GPA\s*:?\s*([1-4])(?![\d.%])|(?<![\d.])([1-4])\s*C?GPA/gi)) {
    const v = Number(m[1] ?? m[2] ?? m[3]);
    if (v >= 1.6 && v <= 4) opts.push(v);
  }
  for (const m of nepal.matchAll(/(\d{2})\s*(?:%|\+|\s*marks)/g)) { const p = Number(m[1]); if (p >= 40 && p <= 100) opts.push(percentToGpa(p)); }
  if (opts.length) w.englishGpaMin = Math.min(...opts);
  const from = nepal.match(/(20\d\d)\s*(?:onwards|and onwards|or later)/i);
  if (from) w.fromYear = Number(from[1]);
  const within = nepal.match(/(?:within (?:the )?last|validity(?: of)?(?: max)?|max)\s*(\d+)\s*years?|(\d+)\s*years? validity/i);
  if (within) w.maxYearsOld = Number(within[1] ?? within[2]);
  w.available = !!(w.englishGpaMin || w.moi || w.ukDegree);
  if (!w.available) review.push("Waiver: couldn't read the no-IELTS rule");
}

function readGap(text: string, level: ProgramLevel, r: Rules) {
  const t = norm(text);
  let seg = t;
  const parts = t.split(/\s*[/|]\s*/);
  if (parts.length > 1) {
    const wantPG = !SCHOOL_LEVELS.includes(level);
    const pick = parts.find((p) => (wantPG ? /\(PG\)|postgrad/i : /\(UG\)|undergrad/i).test(p));
    if (pick) seg = pick;
  }
  const yrs = seg.match(/(\d{1,2})\s*-?\s*years?/i);
  if (yrs) r.gap.maxYears = Number(yrs[1]);
  const from = seg.match(/(20\d\d)\s*(?:onwards|or later|pass ?out)/i) ?? seg.match(/accepted from (20\d\d)/i);
  if (from) r.gap.fromYear = Number(from[1]);
  if (!yrs && !from && /accept|consider/i.test(seg)) r.gap.considered = true;
}

function amounts(text: string, skip?: RegExp): number[] {
  // Drop lines about extras ("ADDITIONAL £3,500 FOR PLACEMENT", "Net fees after scholarship")
  const t = norm(text)
    .replace(/\[[^\]]*\]/g, "")
    .replace(/\(\s*after scholarship[^)]*\)/gi, "")
    .split(" / ").filter((s) => !skip || !skip.test(s)).join(" / ");
  const out: number[] = [];
  for (const m of t.matchAll(/(?:£|GBP)\s*([\d,]+(?:\.\d+)?)/gi)) out.push(Number(m[1].replace(/,/g, "")));
  if (!out.length) for (const m of t.matchAll(/\b(\d{1,2},\d{3}|\d{5})\b/g)) out.push(Number(m[1].replace(/,/g, "")));
  return out.filter((n) => n >= 500 && n <= 80000);
}

/** Read one programme column's criteria. */
export function readProgram(level: ProgramLevel, texts: ProgramTexts): ReadResult {
  const r: Rules = { academic: {}, english: {}, waiver: { available: null }, gap: {}, fee: {} };
  const review: string[] = [];

  if (texts.academic) {
    if (SCHOOL_LEVELS.includes(level)) readSchool(texts.academic, r, review);
    else if (level === "PG" || level === "PRE_MASTERS") readBachelor(texts.academic, r, review);
    else review.push(`Academic: ${level === "TOP_UP" ? "top-up (diploma entry)" : "unusual programme"}, check by hand`);
    if (level === "PRE_MASTERS" && /term/i.test(texts.academic)) review.push("Academic: minimum depends on the number of pre-masters terms");
  } else review.push("Academic: missing in the sheet");

  if (texts.english) readEnglish(texts.english, r, review);
  else review.push("English: missing in the sheet");

  if (texts.waiver) readWaiver(texts.waiver, r, review);
  if (texts.gap) readGap(texts.gap, level, r);

  if (texts.fee) {
    const a = amounts(texts.fee, /additional|placement|deposit|remaining \d+ months|english & research/i).filter((n) => n >= 3000);
    if (a.length) { r.fee.min = Math.min(...a); r.fee.max = Math.max(...a); }
    else review.push("Fee: no amount found");
  }
  if (texts.scholarship) {
    const a = amounts(texts.scholarship);
    if (a.length) r.scholarshipMax = Math.max(...a);
  }
  return { rules: r, review: [...new Set(review)] };
}

/**
 * Keep only known fields with sensible values from an admin's correction.
 * A field set to null means "clear it" (so a wrongly read value can be removed).
 */
export function sanitizeOverride(input: unknown): Partial<Rules> {
  const src = (input && typeof input === "object" ? input : {}) as Record<string, Record<string, unknown> | unknown>;
  const numIn = (v: unknown, lo: number, hi: number) => (v === null ? null : typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? v : undefined);
  const bool = (v: unknown) => (v === null ? null : typeof v === "boolean" ? v : undefined);
  const score = (v: unknown, lo: number, hi: number): TestScore | null | undefined => {
    if (v === null) return null;
    if (!v || typeof v !== "object") return undefined;
    const o = v as Record<string, unknown>;
    const overall = numIn(o.overall, lo, hi);
    if (typeof overall !== "number") return undefined;
    const band = numIn(o.band, lo, hi);
    return { overall, band: typeof band === "number" ? band : null };
  };
  const pick = <T extends object>(sec: unknown, spec: Record<string, (v: unknown) => unknown>): T | undefined => {
    if (!sec || typeof sec !== "object") return undefined;
    const out: Record<string, unknown> = {};
    for (const [k, fn] of Object.entries(spec)) {
      if (!(k in (sec as object))) continue;
      const v = fn((sec as Record<string, unknown>)[k]);
      if (v !== undefined) out[k] = v;
    }
    return Object.keys(out).length ? (out as T) : undefined;
  };
  const gpa = (v: unknown) => numIn(v, 0, 4);
  const pct = (v: unknown) => numIn(v, 0, 100);
  const result: Partial<Rules> = {};
  const academic = pick<Rules["academic"]>(src.academic, {
    gpaMin: gpa, gpaMax: gpa, percentMin: pct, percentMax: pct, mathsGpaMin: gpa,
    bachelor4yrPercentMin: pct, bachelor3yrPercentMin: pct, bachelorPercentMax: pct, bachelorGpaMin: gpa,
    threeYearAccepted: bool, anyPercent: bool,
  });
  const english = pick<Rules["english"]>(src.english, {
    ielts: (v) => score(v, 4, 9), pte: (v) => score(v, 10, 90), duolingo: (v) => numIn(v, 10, 160), varies: bool, freeTest: bool,
  });
  const waiver = pick<Rules["waiver"]>(src.waiver, {
    available: bool, englishGpaMin: gpa, moi: bool, ukDegree: bool, fromYear: (v) => numIn(v, 2000, 2100), maxYearsOld: (v) => numIn(v, 0, 30),
  });
  const gap = pick<Rules["gap"]>(src.gap, { maxYears: (v) => numIn(v, 0, 40), fromYear: (v) => numIn(v, 2000, 2100), considered: bool });
  const fee = pick<Rules["fee"]>(src.fee, { min: (v) => numIn(v, 0, 100000), max: (v) => numIn(v, 0, 100000) });
  if (academic) result.academic = academic;
  if (english) result.english = english;
  if (waiver) result.waiver = waiver;
  if (gap) result.gap = gap;
  if (fee) result.fee = fee;
  const sch = numIn(src.scholarshipMax, 0, 100000);
  if (sch !== undefined) result.scholarshipMax = sch ?? undefined;
  return result;
}

/** Drop fields an override cleared (null) so they read as "not set" */
function compact<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined)) as T;
}

/** Admin corrections win over what was read from the sheet, section by section. */
export function mergeRules(read: Rules, override: Partial<Rules> | null | undefined): Rules {
  if (!override) return read;
  const waiver = compact({ ...read.waiver, ...override.waiver });
  return {
    academic: compact({ ...read.academic, ...override.academic }),
    english: compact({ ...read.english, ...override.english }),
    waiver: { ...waiver, available: waiver.available ?? null },
    gap: compact({ ...read.gap, ...override.gap }),
    fee: compact({ ...read.fee, ...override.fee }),
    scholarshipMax: override.scholarshipMax ?? read.scholarshipMax,
  };
}
