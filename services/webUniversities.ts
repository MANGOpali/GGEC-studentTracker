// UK universities that aren't partners, entered from their official websites.
// Stored like sheet universities so the assessment treats them the same way:
// University (source "WEB", isPartner false) -> one UniversityIntake (intake "WEB",
// applies to every intake) -> a UG and/or PG UniversityProgram with the rules.
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { universityKey } from "@/lib/ukSheets/parseWorkbook";
import type { Rules } from "@/lib/ukSheets/rules";

export const WEB_INTAKE = "WEB";

const num = (lo: number, hi: number) => z.number().min(lo).max(hi).nullish();
const levelSchema = z.object({
  feeMin: num(1000, 100000), feeMax: num(1000, 100000),
  // Bachelor's (UG): Grade 12
  gpaMin: num(0, 4), percentMin: num(0, 100), mathsGpaMin: num(0, 4),
  // Master's (PG): bachelor's
  bachelorPercentMin: num(0, 100), bachelor3yrPercentMin: num(0, 100), bachelorGpaMin: num(0, 4), threeYearAccepted: z.boolean().nullish(),
  ieltsOverall: num(4, 9), ieltsBand: num(4, 9), pteOverall: num(10, 90), pteBand: num(10, 90),
  waiverAvailable: z.boolean().nullish(), englishGpaMin: num(0, 4), moi: z.boolean().nullish(),
  scholarship: z.string().max(500).nullish(),
  notes: z.string().max(2000).nullish(),
  sourceUrl: z.string().url().max(500).nullish(),
});
export const webUniversitySchema = z.object({
  name: z.string().trim().min(3).max(160),
  city: z.string().trim().max(80).nullish(),
  website: z.string().url().max(300).nullish(),
  sourceUrl: z.string().url().max(500),
  checkedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  ug: levelSchema.nullish(),
  pg: levelSchema.nullish(),
});
export type WebUniversityInput = z.infer<typeof webUniversitySchema>;
export type WebLevelInput = z.infer<typeof levelSchema>;

const gbp = (n: number) => `£${Math.round(n).toLocaleString("en-GB")}`;
const def = <T,>(v: T | null | undefined): v is T => v !== null && v !== undefined;

function toRules(l: WebLevelInput, level: "UG" | "PG"): Rules {
  const r: Rules = { academic: {}, english: {}, waiver: { available: def(l.waiverAvailable) ? l.waiverAvailable : null }, gap: {}, fee: {} };
  if (level === "UG") {
    if (def(l.gpaMin)) r.academic.gpaMin = l.gpaMin;
    if (def(l.percentMin)) r.academic.percentMin = l.percentMin;
    if (def(l.mathsGpaMin)) r.academic.mathsGpaMin = l.mathsGpaMin;
  } else {
    if (def(l.bachelorPercentMin)) r.academic.bachelor4yrPercentMin = l.bachelorPercentMin;
    if (def(l.bachelor3yrPercentMin)) r.academic.bachelor3yrPercentMin = l.bachelor3yrPercentMin;
    if (def(l.bachelorGpaMin)) r.academic.bachelorGpaMin = l.bachelorGpaMin;
    if (def(l.threeYearAccepted)) r.academic.threeYearAccepted = l.threeYearAccepted;
  }
  if (def(l.ieltsOverall)) r.english.ielts = { overall: l.ieltsOverall, band: l.ieltsBand ?? null };
  if (def(l.pteOverall)) r.english.pte = { overall: l.pteOverall, band: l.pteBand ?? null };
  if (def(l.englishGpaMin)) r.waiver.englishGpaMin = l.englishGpaMin;
  if (l.moi) r.waiver.moi = true;
  if (def(l.feeMin)) r.fee.min = l.feeMin;
  if (def(l.feeMax) || def(l.feeMin)) r.fee.max = l.feeMax ?? l.feeMin ?? undefined;
  return r;
}

/** Readable summaries, shown in the university detail table like sheet text */
function toTexts(l: WebLevelInput, level: "UG" | "PG") {
  const academic = level === "UG"
    ? [[def(l.gpaMin) && `12th grade: GPA ${l.gpaMin}`, def(l.percentMin) && `${l.percentMin}%`].filter(Boolean).join(" or "), def(l.mathsGpaMin) && `Maths GPA ${l.mathsGpaMin}`].filter(Boolean).join(" / ")
    : [def(l.bachelorPercentMin) && `Bachelor's: ${l.bachelorPercentMin}%`, def(l.bachelor3yrPercentMin) && `3-year degree: ${l.bachelor3yrPercentMin}%`, def(l.bachelorGpaMin) && `CGPA ${l.bachelorGpaMin}`, l.threeYearAccepted === false && "4-year degrees only"].filter(Boolean).join(" / ");
  const english = [def(l.ieltsOverall) && `IELTS ${l.ieltsOverall}${def(l.ieltsBand) ? ` (${l.ieltsBand} each band)` : ""}`, def(l.pteOverall) && `PTE ${l.pteOverall}${def(l.pteBand) ? ` (${l.pteBand} each band)` : ""}`].filter(Boolean).join(" / ");
  const waiver = l.waiverAvailable === false ? "Not accepted"
    : [def(l.englishGpaMin) && `12th English GPA ${l.englishGpaMin}+`, l.moi && "MOI accepted"].filter(Boolean).join(" / ") || null;
  const fee = def(l.feeMin) ? (def(l.feeMax) && l.feeMax !== l.feeMin ? `${gbp(l.feeMin)} – ${gbp(l.feeMax)} per year` : `${gbp(l.feeMin)} per year`) : null;
  return { academic: academic || null, english: english || null, waiver, fee, scholarship: l.scholarship || null, notes: l.notes || null };
}

/** Create or update one website university (matched by name). Returns its id. */
export async function saveWebUniversity(input: WebUniversityInput, userId: string, id?: string): Promise<string> {
  const key = `web:${universityKey(input.name)}`;
  const checkedAt = new Date(`${input.checkedAt}T00:00:00Z`);
  const fees = [input.ug, input.pg].flatMap((l) => (l ? [l.feeMin, l.feeMax] : [])).filter(def);
  const uniData = {
    name: input.name, city: input.city ?? null, website: input.website ?? null, sourceUrl: input.sourceUrl,
    checkedAt, country: "UK", currency: "GBP", source: "WEB", isPartner: false, isActive: true, sheetKey: key,
    tuitionFeeMin: fees.length ? Math.min(...fees) : null, tuitionFeeMax: fees.length ? Math.max(...fees) : null,
  };

  const existing = id
    ? await prisma.university.findFirst({ where: { id, source: "WEB" }, select: { id: true } })
    : await prisma.university.findFirst({ where: { sheetKey: key, source: "WEB" }, select: { id: true } });
  if (id && !existing) throw new Error("Not found");
  const partner = await prisma.university.findFirst({ where: { sheetKey: universityKey(input.name), source: "SHEET", isActive: true }, select: { name: true } });
  if (partner) throw new Error(`${partner.name} is already a partner from the sheet`);

  const uni = existing
    ? await prisma.university.update({ where: { id: existing.id }, data: uniData, select: { id: true } })
    : await prisma.university.create({ data: { ...uniData, createdById: userId }, select: { id: true } });

  const intake = await prisma.universityIntake.upsert({
    where: { universityId_intake: { universityId: uni.id, intake: WEB_INTAKE } },
    create: { universityId: uni.id, intake: WEB_INTAKE, tabName: "Website", syncedAt: checkedAt },
    update: { syncedAt: checkedAt },
    select: { id: true },
  });

  const programs: Prisma.UniversityProgramCreateManyInput[] = [];
  for (const level of ["UG", "PG"] as const) {
    const l = level === "UG" ? input.ug : input.pg;
    if (!l) continue;
    const t = toTexts(l, level);
    programs.push({
      intakeId: intake.id, column: level === "UG" ? "Undergraduate (website)" : "Postgraduate (website)", level,
      academicText: t.academic, englishText: t.english, waiverText: t.waiver, feeText: t.fee, scholarshipText: t.scholarship,
      otherNotes: { Source: l.sourceUrl ?? input.sourceUrl, ...(t.notes ? { Notes: t.notes } : {}) },
      rules: toRules(l, level) as unknown as Prisma.InputJsonValue,
      reviewReasons: [], reviewedAt: new Date(), reviewedById: userId, textHash: "web",
    });
  }
  await prisma.$transaction([
    prisma.universityProgram.deleteMany({ where: { intakeId: intake.id } }),
    ...(programs.length ? [prisma.universityProgram.createMany({ data: programs })] : []),
  ]);
  return uni.id;
}

/** Back to the form: the saved rules as form fields */
export function fromRules(r: Rules, notes: Record<string, string> | null, scholarship: string | null): WebLevelInput {
  return {
    feeMin: r.fee.min ?? null, feeMax: r.fee.max ?? null,
    gpaMin: r.academic.gpaMin ?? null, percentMin: r.academic.percentMin ?? null, mathsGpaMin: r.academic.mathsGpaMin ?? null,
    bachelorPercentMin: r.academic.bachelor4yrPercentMin ?? null, bachelor3yrPercentMin: r.academic.bachelor3yrPercentMin ?? null,
    bachelorGpaMin: r.academic.bachelorGpaMin ?? null, threeYearAccepted: r.academic.threeYearAccepted ?? null,
    ieltsOverall: r.english.ielts?.overall ?? null, ieltsBand: r.english.ielts?.band ?? null,
    pteOverall: r.english.pte?.overall ?? null, pteBand: r.english.pte?.band ?? null,
    waiverAvailable: r.waiver.available, englishGpaMin: r.waiver.englishGpaMin ?? null, moi: r.waiver.moi ?? null,
    scholarship, notes: notes?.Notes ?? null, sourceUrl: notes?.Source ?? null,
  };
}
