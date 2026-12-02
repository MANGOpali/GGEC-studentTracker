import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { SessionData, sessionOptions } from "@/lib/session";
import { prisma } from "@/lib/db";
import { mergeRules, type Rules } from "@/lib/ukSheets/rules";

const ROLES = ["ADMIN", "COUNSELLOR", "RECEPTIONIST"];

/**
 * Everything the assessment screen needs for one intake, in one response:
 * universities, their criteria columns (admin fixes merged in) and course counts.
 * About 50 universities × 2 columns, so the browser does all the matching itself.
 * ?intake=JAN_2027 (default: the first saved sheet)
 */
export async function GET(request: NextRequest) {
  const session = await getIronSession<SessionData>(request, NextResponse.next(), sessionOptions);
  if (!session.userId || !ROLES.includes(session.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const sheets = await prisma.universitySheet.findMany({
    orderBy: { createdAt: "asc" },
    select: { intake: true, label: true, lastSyncedAt: true, lastError: true },
  });
  const wanted = new URL(request.url).searchParams.get("intake");
  const intake = sheets.find((s) => s.intake === wanted)?.intake ?? sheets[0]?.intake;
  if (!intake) return NextResponse.json({ sheets: [], intake: null, universities: [] });

  const [rows, courseCounts] = await Promise.all([
    prisma.universityIntake.findMany({
      // This intake's partner tabs, plus non-partner universities from websites (they apply to every intake)
      where: { intake: { in: [intake, "WEB"] }, university: { isActive: true } },
      select: {
        tabName: true, flyerUrl: true, closed: true, deadlines: true, notes: true,
        university: { select: { id: true, name: true, isPartner: true, source: true, sourceUrl: true, website: true, checkedAt: true } },
        programs: {
          select: {
            id: true, column: true, level: true, closed: true, rules: true, override: true, reviewReasons: true, reviewedAt: true,
            academicText: true, englishText: true, waiverText: true, feeText: true, scholarshipText: true, gapText: true, casText: true, otherNotes: true,
          },
        },
      },
    }),
    prisma.universityCourse.groupBy({
      by: ["universityId", "courseLevel"],
      where: { intake, source: "SHEET" },
      _count: { _all: true },
    }),
  ]);

  const counts = new Map<string, { UG: number; PG: number }>();
  for (const c of courseCounts) {
    const cur = counts.get(c.universityId) ?? { UG: 0, PG: 0 };
    if (c.courseLevel === "UG" || c.courseLevel === "PG") cur[c.courseLevel] = c._count._all;
    counts.set(c.universityId, cur);
  }

  const universities = rows.map((r) => ({
    id: r.university.id,
    name: r.university.name,
    isPartner: r.university.isPartner,
    source: r.university.source,
    sourceUrl: r.university.sourceUrl,
    website: r.university.website,
    checkedAt: r.university.checkedAt,
    tabName: r.tabName,
    flyerUrl: r.flyerUrl,
    closed: r.closed,
    notes: r.notes,
    deadlines: r.deadlines,
    courses: counts.get(r.university.id) ?? { UG: 0, PG: 0 },
    programs: r.programs.map((p) => ({
      id: p.id, column: p.column, level: p.level, closed: p.closed,
      rules: mergeRules(p.rules as unknown as Rules, p.override as Partial<Rules> | null),
      unreviewed: p.reviewReasons.length > 0 && !p.reviewedAt,
      texts: {
        academic: p.academicText, english: p.englishText, waiver: p.waiverText, fee: p.feeText,
        scholarship: p.scholarshipText, gap: p.gapText, cas: p.casText,
      },
      otherNotes: p.otherNotes,
    })),
  }));

  return NextResponse.json({ sheets, intake, universities });
}
