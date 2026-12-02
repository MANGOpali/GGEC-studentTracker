// Sync one partner UK Google Sheet (one intake) into University / UniversityIntake /
// UniversityProgram / UniversityCourse. Admin-only (button) and nightly cron.
//
// Writes only what changed: the first sync creates everything with a handful of bulk
// queries; later syncs update the rows whose sheet text changed. Admin corrections
// (`override`) are never touched by a sync. When a reviewed column's text changes in the
// sheet, its review is cleared so the admin looks again.
import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { readXlsx } from "@/lib/xlsx";
import { parseWorkbook, universityKey, type SheetUniversity } from "@/lib/ukSheets/parseWorkbook";
import { readProgram } from "@/lib/ukSheets/rules";

export interface SyncStats {
  universities: number; newUniversities: number;
  programs: number; changedPrograms: number; removedPrograms: number;
  needsReview: number; courses: number;
  warnings: string[]; ms: number;
}

/** Accepts a full Google Sheets URL or a bare id */
export function sheetIdFrom(url: string): string | null {
  const m = url.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,})/) ?? url.match(/^([a-zA-Z0-9_-]{20,})$/);
  return m ? m[1] : null;
}

const SMALL = new Set(["of", "the", "for", "and", "at", "in", "on"]);
/** "UNIVERSITY OF EAST LONDON" -> "University of East London"; keeps short acronyms (ISC, UGIC) */
export function titleCase(raw: string): string {
  const name = raw.replace(/\s*\(Progression Degree for Pathway\)\s*/i, " ").replace(/\s+/g, " ").trim();
  const letters = name.replace(/[^A-Za-z]/g, "");
  const upper = letters.replace(/[^A-Z]/g, "").length;
  if (!letters || upper / letters.length < 0.7) return name; // already mixed case
  return name
    .toLowerCase()
    .split(/(\s+|-|\(|\))/)
    .map((w, i) => {
      if (/^\s+$|^[-()]$/.test(w) || !w) return w;
      if (/^(isc|icas|ugic|ubic|enuic|ukic|buic|icd|ucic|uk|ug|pg|mres|dba|lsbu)$/.test(w)) return w.toUpperCase();
      if (i > 0 && SMALL.has(w)) return w;
      return w[0].toUpperCase() + w.slice(1);
    })
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}

const hash = (v: unknown) => createHash("sha1").update(JSON.stringify(v)).digest("hex");

async function download(sheetId: string): Promise<Buffer> {
  const res = await fetch(`https://docs.google.com/spreadsheets/d/${sheetId}/export?format=xlsx`, {
    redirect: "follow",
    signal: AbortSignal.timeout(60_000),
  });
  const type = res.headers.get("content-type") ?? "";
  if (!res.ok || !/spreadsheetml|octet-stream/.test(type)) {
    throw new Error(res.status === 404 || /html/.test(type)
      ? "Google would not share the sheet. Set it to “Anyone with the link can view”."
      : `Google returned ${res.status}`);
  }
  return Buffer.from(await res.arrayBuffer());
}

function feeRange(u: SheetUniversity): { min: number | null; max: number | null } {
  let min: number | null = null, max: number | null = null;
  for (const p of u.programs) {
    const { rules } = readProgram(p.level, p.texts);
    if (rules.fee.min !== undefined) min = min === null ? rules.fee.min : Math.min(min, rules.fee.min);
    if (rules.fee.max !== undefined) max = max === null ? rules.fee.max : Math.max(max, rules.fee.max);
  }
  return { min, max };
}

export async function syncUkSheet(intake: string, userId: string): Promise<SyncStats> {
  const started = Date.now();
  const sheet = await prisma.universitySheet.findUnique({ where: { intake } });
  if (!sheet) throw new Error(`No sheet set up for ${intake}`);
  const sheetId = sheetIdFrom(sheet.sheetUrl);
  if (!sheetId) throw new Error("The sheet link is not a Google Sheets link");

  try {
    const wb = parseWorkbook(readXlsx(await download(sheetId)));
    const now = new Date();
    const stats: SyncStats = {
      universities: wb.universities.length, newUniversities: 0, programs: 0, changedPrograms: 0, removedPrograms: 0,
      needsReview: 0, courses: 0, warnings: wb.warnings, ms: 0,
    };

    // ── Universities ──
    const existing = await prisma.university.findMany({
      where: { source: "SHEET" },
      select: { id: true, sheetKey: true, name: true, flyer: true, tuitionFeeMin: true, tuitionFeeMax: true },
    });
    const byKey = new Map(existing.map((u) => [u.sheetKey!, u]));
    const parsed = wb.universities.map((u) => ({ u, key: universityKey(u.name), name: titleCase(u.name), fee: feeRange(u) }));

    const toCreate = parsed.filter((p) => !byKey.has(p.key));
    // The same university can appear twice in a sheet (e.g. two Aston tabs): create once
    const createKeys = new Set<string>();
    const created = toCreate.length
      ? await prisma.university.createManyAndReturn({
          data: toCreate.filter((p) => !createKeys.has(p.key) && createKeys.add(p.key)).map((p) => ({
            name: p.name, country: "UK", currency: "GBP", source: "SHEET", sheetKey: p.key, isPartner: true,
            flyer: p.u.flyerUrl, tuitionFeeMin: p.fee.min, tuitionFeeMax: p.fee.max, createdById: userId, checkedAt: now,
          })),
          select: { id: true, sheetKey: true, name: true, flyer: true, tuitionFeeMin: true, tuitionFeeMax: true },
        })
      : [];
    stats.newUniversities = created.length;
    for (const c of created) byKey.set(c.sheetKey!, c);

    const uniUpdates: Prisma.PrismaPromise<unknown>[] = [];
    for (const p of parsed) {
      const cur = byKey.get(p.key)!;
      if (created.some((c) => c.id === cur.id)) continue;
      const flyer = p.u.flyerUrl ?? cur.flyer;
      const feeMin = p.fee.min === null ? cur.tuitionFeeMin : Math.min(p.fee.min, cur.tuitionFeeMin ?? Infinity);
      const feeMax = p.fee.max === null ? cur.tuitionFeeMax : Math.max(p.fee.max, cur.tuitionFeeMax ?? 0);
      if (cur.name !== p.name || flyer !== cur.flyer || feeMin !== cur.tuitionFeeMin || feeMax !== cur.tuitionFeeMax) {
        uniUpdates.push(prisma.university.update({ where: { id: cur.id }, data: { name: p.name, flyer, tuitionFeeMin: feeMin, tuitionFeeMax: feeMax, checkedAt: now, isActive: true } }));
      }
    }

    // ── Intakes (one per university tab) ──
    const intakeRows = await prisma.universityIntake.findMany({ where: { intake }, select: { id: true, universityId: true } });
    const intakeByUni = new Map(intakeRows.map((r) => [r.universityId, r.id]));
    const seenUni = new Set<string>();
    const intakeCreates: Prisma.UniversityIntakeCreateManyInput[] = [];
    for (const p of parsed) {
      const uniId = byKey.get(p.key)!.id;
      if (seenUni.has(uniId)) continue; // duplicate tab for the same university: first one wins
      seenUni.add(uniId);
      const data = {
        tabName: p.u.tab, flyerUrl: p.u.flyerUrl, closed: p.u.closed, notes: p.u.notes.join("\n") || null,
        deadlines: p.u.deadlines.length ? (p.u.deadlines as unknown as Prisma.InputJsonValue) : Prisma.DbNull, syncedAt: now,
      };
      const id = intakeByUni.get(uniId);
      if (id) uniUpdates.push(prisma.universityIntake.update({ where: { id }, data }));
      else intakeCreates.push({ universityId: uniId, intake, ...data });
    }
    if (intakeCreates.length) {
      const made = await prisma.universityIntake.createManyAndReturn({ data: intakeCreates, select: { id: true, universityId: true } });
      for (const m of made) intakeByUni.set(m.universityId, m.id);
    }
    // Tabs removed from the sheet: drop that intake (its programmes go with it)
    const goneIntakes = intakeRows.filter((r) => !seenUni.has(r.universityId)).map((r) => r.id);
    if (goneIntakes.length) uniUpdates.push(prisma.universityIntake.deleteMany({ where: { id: { in: goneIntakes } } }));
    if (uniUpdates.length) await prisma.$transaction(uniUpdates);

    // ── Programmes (criteria columns) ──
    const intakeIds = [...new Set(parsed.map((p) => intakeByUni.get(byKey.get(p.key)!.id)!))];
    const progRows = await prisma.universityProgram.findMany({
      where: { intakeId: { in: intakeIds } },
      select: { id: true, intakeId: true, column: true, textHash: true, reviewedAt: true },
    });
    const progByKey = new Map(progRows.map((r) => [`${r.intakeId}|${r.column}`, r]));
    const keep = new Set<string>();
    const progCreates: Prisma.UniversityProgramCreateManyInput[] = [];
    const progUpdates: Prisma.PrismaPromise<unknown>[] = [];
    const done = new Set<string>();
    for (const p of parsed) {
      const intakeId = intakeByUni.get(byKey.get(p.key)!.id)!;
      if (done.has(intakeId)) continue; // duplicate tab
      done.add(intakeId);
      for (const prog of p.u.programs) {
        const k = `${intakeId}|${prog.column}`;
        if (keep.has(k)) continue;
        keep.add(k);
        stats.programs++;
        const { rules, review } = readProgram(prog.level, prog.texts);
        if (review.length) stats.needsReview++;
        const textHash = hash([prog.level, prog.closed, prog.texts, prog.other]);
        const data = {
          level: prog.level, closed: prog.closed || p.u.closed,
          academicText: prog.texts.academic ?? null, englishText: prog.texts.english ?? null, waiverText: prog.texts.waiver ?? null,
          feeText: prog.texts.fee ?? null, scholarshipText: prog.texts.scholarship ?? null, gapText: prog.texts.gap ?? null,
          casText: prog.texts.cas ?? null,
          otherNotes: Object.keys(prog.other).length ? (prog.other as Prisma.InputJsonValue) : Prisma.DbNull,
          rules: rules as unknown as Prisma.InputJsonValue, reviewReasons: review, textHash,
        };
        const cur = progByKey.get(k);
        if (!cur) progCreates.push({ intakeId, column: prog.column, ...data });
        else if (cur.textHash !== textHash) {
          stats.changedPrograms++;
          // Sheet text changed: read it again and ask for a fresh review (the admin's override stays)
          progUpdates.push(prisma.universityProgram.update({ where: { id: cur.id }, data: { ...data, reviewedAt: null, reviewedById: null } }));
        }
      }
    }
    const gone = progRows.filter((r) => !keep.has(`${r.intakeId}|${r.column}`)).map((r) => r.id);
    stats.removedPrograms = gone.length;
    if (gone.length) progUpdates.push(prisma.universityProgram.deleteMany({ where: { id: { in: gone } } }));
    if (progCreates.length) progUpdates.push(prisma.universityProgram.createMany({ data: progCreates }));
    if (progUpdates.length) await prisma.$transaction(progUpdates);

    // ── Courses: replaced wholesale for this intake ──
    const findUni = (name: string) => byKey.get(universityKey(name)) ?? byKey.get(`${universityKey(name)}~pathway`);
    const courseRows: Prisma.UniversityCourseCreateManyInput[] = [];
    const unmatched = new Set<string>();
    for (const c of wb.courses) {
      const uni = findUni(c.university);
      if (!uni) { unmatched.add(c.university); continue; }
      courseRows.push({
        universityId: uni.id, courseName: c.name.slice(0, 300), courseLevel: c.level, intake, source: "SHEET",
        intakeName: sheet.label, campusLocation: c.campus?.slice(0, 120) ?? null,
      });
    }
    if (unmatched.size) stats.warnings.push(`Courses for universities without a tab were skipped: ${[...unmatched].join(", ")}`);
    await prisma.$transaction([
      prisma.universityCourse.deleteMany({ where: { source: "SHEET", intake } }),
      prisma.universityCourse.createMany({ data: courseRows }),
    ]);
    stats.courses = courseRows.length;

    stats.ms = Date.now() - started;
    await prisma.universitySheet.update({
      where: { intake },
      data: { lastSyncedAt: now, lastStats: stats as unknown as Prisma.InputJsonValue, lastError: null },
    });
    return stats;
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await prisma.universitySheet.update({ where: { intake }, data: { lastError: message } }).catch(() => {});
    throw e;
  }
}
