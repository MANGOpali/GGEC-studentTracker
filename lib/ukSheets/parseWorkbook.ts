// Turns the partner UK sheet (one Excel export) into plain data: universities with their
// criteria columns, deadlines and flyer, plus the course list. No database, no rule reading:
// see rules.ts for turning criteria text into numbers. Pure, so it can be tested on a file.
import type { Sheet, CellValue } from "../xlsx";

export type CriteriaKey = "academic" | "english" | "waiver" | "fee" | "scholarship" | "gap" | "cas" | "other";

export interface SheetProgram {
  /** Column heading in the sheet, e.g. "POSTGRADUATE", "INTERNATIONAL YEAR ONE" (+ block title for multi-block tabs) */
  column: string;
  level: ProgramLevel;
  /** Heading says closed / no longer available */
  closed: boolean;
  texts: Partial<Record<Exclude<CriteriaKey, "other">, string>>;
  /** Rows we keep as notes: enrolment fee, previous refusal, placement year… label -> text */
  other: Record<string, string>;
}
export interface SheetUniversity {
  tab: string;
  name: string;
  flyerUrl: string | null;
  closed: boolean;
  notes: string[];
  deadlines: { label: string; date: string | null; text: string }[];
  programs: SheetProgram[];
}
export interface SheetCourse {
  name: string;
  level: "UG" | "PG";
  university: string;
  campus: string | null;
  startDate: string | null;
}
export interface ParsedWorkbook {
  universities: SheetUniversity[];
  courses: SheetCourse[];
  warnings: string[];
}

export type ProgramLevel = "UG" | "PG" | "FOUNDATION" | "IYO" | "PRE_MASTERS" | "TOP_UP" | "OTHER";

const LABELS: [RegExp, CriteriaKey][] = [
  [/^(academic|entry)\b/i, "academic"],
  [/^english\s+(language\s+)?wa+iver|^english\s+language\s+waiver/i, "waiver"],
  [/^english/i, "english"],
  [/^(fee structure|fees?\b)/i, "fee"],
  [/^scholarship/i, "scholarship"],
  [/^gap/i, "gap"],
  [/^cas\b/i, "cas"],
  [/^(enrol+ment fee|university fee|previous refusal|placement year|no pre.?cas|other)/i, "other"],
];
function labelKey(v: CellValue): CriteriaKey | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  if (!s || s.length > 40) return null;
  for (const [re, key] of LABELS) if (re.test(s)) return key;
  return null;
}

const clean = (v: CellValue): string => (v === null || v === undefined ? "" : String(v)).replace(/​/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();

export function levelFromHeading(h: string): ProgramLevel {
  const s = h.toUpperCase();
  if (/PRE.?MASTER/.test(s)) return "PRE_MASTERS";
  if (/YEAR ONE|YEAR 1|IYO/.test(s)) return "IYO";
  if (/FOUNDATION|YEAR ZERO/.test(s)) return "FOUNDATION";
  if (/TOP\s*-?\s*UP/.test(s)) return "TOP_UP";
  if (/POST\s*GRAD|MASTER|\bMSC\b|\bMBA\b|\bPG\b|MRES|NURSING MSC/.test(s)) return "PG";
  if (/U[ND]*D?ERGRAD|UDERGRAD|BACHELOR|\bUG\b|BNURS|NURSING/.test(s)) return "UG";
  return "OTHER";
}

/** Excel serial -> ISO date (YYYY-MM-DD), only for plausible years */
function serialToIso(v: CellValue): string | null {
  if (typeof v !== "number" || v < 40000 || v > 60000) return null;
  const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000);
  return d.toISOString().slice(0, 10);
}

function titleOf(sheet: Sheet): string {
  for (let r = 0; r < Math.min(4, sheet.rows.length); r++) {
    for (const v of sheet.rows[r] ?? []) {
      const s = clean(v);
      if (/UNIVERSITY|COLLEGE|ONCAMPUS|INTERNATIONAL|INSTITUTE|ISC\b|ICAS/i.test(s) && !/RETURN TO MAIN|DOWNLOAD/i.test(s) && s.length < 90) return s.replace(/\s+/g, " ");
    }
  }
  return sheet.name.trim();
}

function parseUniversityTab(sheet: Sheet, warnings: string[]): SheetUniversity | null {
  const rows = sheet.rows;
  const out: SheetUniversity = { tab: sheet.name.trim(), name: titleOf(sheet), flyerUrl: null, closed: false, notes: [], deadlines: [], programs: [] };

  for (const [key, url] of sheet.links) {
    const [r, c] = key.split(",").map(Number);
    if (/flyer/i.test(clean(rows[r]?.[c] ?? null))) { out.flyerUrl = url; break; }
  }

  // Criteria blocks: a run of labelled rows; headings are on the row just above the first one
  let lastHeadings: { col: number; heading: string }[] = [];
  for (let r = 0; r < rows.length; r++) {
    const key = labelKey(rows[r]?.[0] ?? null);
    if (key !== "academic") continue;
    // Headings: the nearest row above (up to 3) with text past column A; a row in between
    // with only column A filled is a block title such as "SCOTLAND CAMPUS"
    const headingsAt = (row: CellValue[] = []) =>
      row.map((v, col) => ({ col, heading: clean(v) })).filter((h) => h.col > 0 && h.heading && !/RETURN TO MAIN|DOWNLOAD|^note/i.test(h.heading));
    let headings: { col: number; heading: string }[] = [];
    for (let up = 1; up <= 3 && r - up >= 0 && headings.length === 0; up++) {
      if (labelKey(rows[r - up]?.[0] ?? null)) break; // ran into the previous block
      headings = headingsAt(rows[r - up]);
    }
    const blockTitle = clean(rows[r - 1]?.[0] ?? null).replace(/RETURN TO MAIN PAGE/i, "").trim();
    if (headings.length === 0) {
      // A second block (e.g. another campus) reuses the columns above it
      headings = lastHeadings.map((h) => ({ col: h.col, heading: blockTitle ? `${h.heading} (${blockTitle})` : h.heading }));
    } else lastHeadings = headings;
    if (headings.length === 0) { warnings.push(`${sheet.name}: criteria at row ${r + 1} have no column headings`); continue; }

    // Two columns with the same heading (Aston has two "POSTGRADUATE") become "POSTGRADUATE (2)"
    const seenHead = new Map<string, number>();
    for (const p of out.programs) seenHead.set(p.column, (seenHead.get(p.column) ?? 0) + 1);
    const programs: SheetProgram[] = headings.map((h) => ({
      column: (() => {
        const base = h.heading.replace(/\s+/g, " ");
        const n = (seenHead.get(base) ?? 0) + 1;
        seenHead.set(base, n);
        return n > 1 ? `${base} (${n})` : base;
      })(),
      level: levelFromHeading(h.heading),
      closed: /closed|no longer avail/i.test(h.heading),
      texts: {},
      other: {},
    }));
    let rr = r;
    for (; rr < rows.length; rr++) {
      const k = labelKey(rows[rr]?.[0] ?? null);
      if (!k) break;
      const label = clean(rows[rr][0]);
      headings.forEach((h, i) => {
        const text = clean(rows[rr]?.[h.col] ?? null);
        if (!text) return;
        if (k === "other") programs[i].other[label] = text;
        else programs[i].texts[k] = programs[i].texts[k] ? `${programs[i].texts[k]}\n${text}` : text;
      });
    }
    out.programs.push(...programs.filter((p) => Object.keys(p.texts).length > 0));
    r = rr - 1;
  }

  // Deadlines: a label cell followed by a date, anywhere in the tab; and "DEADLINES" rows of text
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r] ?? [];
    for (let c = 0; c < row.length - 1; c++) {
      const label = clean(row[c]);
      const iso = serialToIso(row[c + 1]);
      if (label && iso && /deadline|deposit|cas|interview|application|visa|tb\b|enrol/i.test(label) && label.length < 120) {
        out.deadlines.push({ label: label.replace(/\s+/g, " "), date: iso, text: "" });
      }
    }
    if (/^deadlines?$/i.test(clean(row[0] ?? null))) {
      for (const v of row.slice(1)) { const t = clean(v); if (t) out.deadlines.push({ label: "Deadline", date: null, text: t }); }
    }
  }

  // Closed / notes in the first rows ("JANUARY 2027 INTAKE CLOSED", "APPLICATION DEADLINE: CLOSED", "No Longer Available")
  for (let r = 0; r < Math.min(rows.length, 6); r++) {
    for (const v of rows[r] ?? []) {
      const s = clean(v);
      if (/INTAKE CLOSED|DEADLINE:\s*CLOSED|CLOSED FOR/i.test(s)) out.closed = true;
      if (/^note/i.test(s)) out.notes.push(s);
    }
  }
  // "LEEDS TRINITY UNIVERSITY - CLOSED FOR JAN 2027 INTAKE" -> name without the status
  if (/[-–]\s*CLOSED\b.*$/i.test(out.name)) {
    out.closed = true;
    out.name = out.name.replace(/\s*[-–]\s*CLOSED\b.*$/i, "").trim();
  }
  if (out.programs.length === 0) { warnings.push(`${sheet.name}: no criteria table found`); }
  return out;
}

function parseCourseTab(sheet: Sheet, level: "UG" | "PG", warnings: string[]): SheetCourse[] {
  const rows = sheet.rows;
  const head = (rows[0] ?? []).map((v) => clean(v).toUpperCase());
  let colName = head.findIndex((h) => /COURSE NAME/.test(h));
  if (colName < 0) colName = 0;
  const colUni = head.findIndex((h) => /UNIVERSITY/.test(h));
  const colCampus = head.findIndex((h) => /CAMPUS|LOCATION/.test(h));
  const colIntake = head.findIndex((h) => /INTAKE/.test(h));
  if (colUni < 0) { warnings.push(`${sheet.name}: no UNIVERSITY column`); return []; }
  const out: SheetCourse[] = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r] ?? [];
    const name = clean(row[colName] ?? null);
    const uni = clean(row[colUni] ?? null);
    if (!name || !uni) continue;
    out.push({
      name: name.replace(/\s+/g, " "),
      level,
      university: uni.replace(/\s+/g, " "),
      campus: colCampus >= 0 ? clean(row[colCampus] ?? null) || null : null,
      startDate: colIntake >= 0 ? serialToIso(row[colIntake] ?? null) : null,
    });
  }
  return out;
}

export function parseWorkbook(sheets: Sheet[]): ParsedWorkbook {
  const warnings: string[] = [];
  const universities: SheetUniversity[] = [];
  const courses: SheetCourse[] = [];
  for (const s of sheets) {
    const n = s.name.trim().toUpperCase();
    if (n === "HOME PAGE") continue;
    if (n === "UG_COURSES") { courses.push(...parseCourseTab(s, "UG", warnings)); continue; }
    if (n === "PG_COURSES") { courses.push(...parseCourseTab(s, "PG", warnings)); continue; }
    const u = parseUniversityTab(s, warnings);
    if (u) universities.push(u);
  }
  return { universities, courses, warnings };
}

const STOP = new Set(["university", "of", "the", "for", "and", "at", "college", "london", "st", "saint", "uk", "campus", "onc", "oncampus"]);
/** Name key for matching course-tab university names to tab titles: "York St. John University" -> "yorkjohn".
 *  Pathway colleges (ISC, ICAS, international colleges) get their own key so they never merge with the university. */
export function universityKey(name: string): string {
  const pathway = /\bICAS\b|ONCAMPUS|INTERNATIONAL COLLEGE|\bISC\b|\(I[A-Z]*C\)|\bICD\b/i.test(name);
  const base = name
    .toLowerCase()
    .replace(/\s*[-–]\s*closed\b.*$/i, "")
    .replace(/\bcniversity\b/g, "university")
    .replace(/\(.*?\)/g, " ")
    .replace(/&/g, " and ")
    .replace(/[^a-z\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w && !STOP.has(w) && w !== "isc" && w !== "icas" && w !== "international")
    .join("");
  return pathway ? `${base}~pathway` : base;
}
