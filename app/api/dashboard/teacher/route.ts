import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { SessionData, sessionOptions } from "@/lib/session";
import { prisma } from "@/lib/db";

type ShiftRow = { id: string; name: string; startTime: string; endTime: string; days: string[]; students: number; markedToday: number };
type AbsentRow = { id: string; leadId: string; studentName: string; phone: string; studentStatus: string; lastPresent: Date | null; shiftName: string | null };

/**
 * Teacher dashboard: counts by student status, today's classes with whether attendance
 * is marked, and active students who haven't attended for 7+ days.
 * Three queries in parallel (one round trip). "Today" is Nepal time, not the server's UTC day.
 */
export async function GET(request: NextRequest) {
  const session = await getIronSession<SessionData>(request, NextResponse.next(), sessionOptions);
  if (!session.userId || session.role !== "TEACHER") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const me = session.userId;

  const [byStatus, shifts, absent] = await Promise.all([
    prisma.$queryRaw<{ studentStatus: string | null; n: number }[]>`
      SELECT "studentStatus"::text AS "studentStatus", count(*)::int AS n
      FROM "Lead"
      WHERE "teacherId" = ${me} AND "isArchived" = false
      GROUP BY 1`,
    prisma.$queryRaw<ShiftRow[]>`
      SELECT s.id, s.name, s."startTime", s."endTime", s.days,
             count(DISTINCT l.id)::int AS students,
             count(DISTINCT a."leadId")::int AS "markedToday"
      FROM "Lead" l
      JOIN "Shift" s ON s.id = l."shiftId"
      LEFT JOIN "Attendance" a ON a."leadId" = l.id AND a."shiftId" = s.id
        AND a.date = (now() AT TIME ZONE 'Asia/Kathmandu')::date
      WHERE l."teacherId" = ${me} AND l."isArchived" = false
        AND (l."studentStatus" IS NULL OR l."studentStatus"::text IN ('ACTIVE', 'TRIAL', 'HOLD'))
      GROUP BY s.id
      ORDER BY s."startTime"`,
    prisma.$queryRaw<AbsentRow[]>`
      SELECT l.id, l."leadId", l."studentName", l.phone, l."studentStatus"::text AS "studentStatus",
             sh.name AS "shiftName",
             (SELECT max(x.date) FROM "Attendance" x WHERE x."leadId" = l.id AND x.status IN ('PRESENT', 'LATE')) AS "lastPresent"
      FROM "Lead" l
      LEFT JOIN "Shift" sh ON sh.id = l."shiftId"
      WHERE l."teacherId" = ${me} AND l."isArchived" = false
        AND l."studentStatus"::text IN ('ACTIVE', 'TRIAL')
        AND NOT EXISTS (
          SELECT 1 FROM "Attendance" x WHERE x."leadId" = l.id AND x.status IN ('PRESENT', 'LATE')
            AND x.date >= (now() AT TIME ZONE 'Asia/Kathmandu')::date - 7)
      ORDER BY "lastPresent" ASC NULLS FIRST
      LIMIT 10`,
  ]);

  const counts: Record<string, number> = { ALL: 0, ACTIVE: 0, TRIAL: 0, HOLD: 0, COMPLETE: 0, DROPPED: 0, NONE: 0 };
  for (const r of byStatus) {
    counts[r.studentStatus ?? "NONE"] = r.n;
    counts.ALL += r.n;
  }

  // Class days are stored as names ("Sun", "Monday", …); match today's weekday in Nepal
  const today = new Date().toLocaleDateString("en-US", { weekday: "long", timeZone: "Asia/Kathmandu" }).toLowerCase();
  const runsToday = (days: string[]) =>
    !days?.length || days.some((d) => today.startsWith(d.trim().toLowerCase().slice(0, 3)));

  return NextResponse.json({
    counts,
    shifts: shifts.map((s) => ({ ...s, today: runsToday(s.days) })),
    absent,
  });
}
