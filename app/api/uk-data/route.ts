import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { SessionData, sessionOptions } from "@/lib/session";
import { prisma } from "@/lib/db";
import { sheetIdFrom } from "@/services/ukSheetSync";

/** The two partner sheets, used until admin saves their own settings */
const DEFAULT_SHEETS = [
  { intake: "JAN_2027", label: "January 2027", sheetUrl: "https://docs.google.com/spreadsheets/d/1YbzkmU_lG3MU8xkxshPvoX-w6-wFwptLSvZ7eGi8SAE/edit" },
  { intake: "SEP_2026", label: "September 2026", sheetUrl: "https://docs.google.com/spreadsheets/d/15GRhKSL2cgyNrqp3CmViwE6BljTek6QhbqEWXRqFsyI/edit" },
];

async function admin(request: NextRequest) {
  const session = await getIronSession<SessionData>(request, NextResponse.next(), sessionOptions);
  return session.userId && session.role === "ADMIN" ? session : null;
}

/** Sheets with their last sync, plus counts for the University data page */
export async function GET(request: NextRequest) {
  if (!(await admin(request))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const [saved, counts] = await Promise.all([
    prisma.universitySheet.findMany({ orderBy: { createdAt: "asc" } }),
    prisma.$queryRaw<{ intake: string; universities: number; programs: number; review: number; courses: number }[]>`
      SELECT i.intake,
             count(DISTINCT i."universityId")::int AS universities,
             count(p.id)::int AS programs,
             count(p.id) FILTER (WHERE cardinality(p."reviewReasons") > 0 AND p."reviewedAt" IS NULL)::int AS review,
             (SELECT count(*)::int FROM "UniversityCourse" c WHERE c.intake = i.intake AND c.source = 'SHEET') AS courses
      FROM "UniversityIntake" i
      LEFT JOIN "UniversityProgram" p ON p."intakeId" = i.id
      GROUP BY i.intake`,
  ]);
  const byIntake = new Map(counts.map((c) => [c.intake, c]));
  const sheets = [
    ...saved.map((s) => ({ ...s, saved: true })),
    ...DEFAULT_SHEETS.filter((d) => !saved.some((s) => s.intake === d.intake)).map((d) => ({
      ...d, id: null, saved: false, lastSyncedAt: null, lastStats: null, lastError: null,
    })),
  ].map((s) => ({ ...s, counts: byIntake.get(s.intake) ?? null }));

  return NextResponse.json({ sheets });
}

/** Save a sheet's link and label (creates it the first time) */
export async function PUT(request: NextRequest) {
  if (!(await admin(request))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const body = await request.json().catch(() => null);
  const intake = typeof body?.intake === "string" ? body.intake.trim().toUpperCase() : "";
  const label = typeof body?.label === "string" ? body.label.trim() : "";
  const sheetUrl = typeof body?.sheetUrl === "string" ? body.sheetUrl.trim() : "";
  if (!/^[A-Z]{3}_\d{4}$/.test(intake)) return NextResponse.json({ error: "Intake must look like JAN_2027" }, { status: 400 });
  if (!label) return NextResponse.json({ error: "Give the intake a name" }, { status: 400 });
  if (!sheetIdFrom(sheetUrl)) return NextResponse.json({ error: "Paste the Google Sheets link" }, { status: 400 });

  const sheet = await prisma.universitySheet.upsert({
    where: { intake },
    create: { intake, label, sheetUrl },
    update: { label, sheetUrl },
  });
  return NextResponse.json({ sheet });
}
