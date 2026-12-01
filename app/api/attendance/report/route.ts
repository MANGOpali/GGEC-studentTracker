import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { Prisma } from "@prisma/client";
import { SessionData, sessionOptions } from "@/lib/session";
import { prisma } from "@/lib/db";
import { eligibleStudentsSql } from "@/lib/attendanceScope";

const LOW = 0.75; // below this attendance rate a student is flagged

type ClassRow = {
  id: string; name: string; startTime: string; endTime: string;
  days: number; marks: number; attended: number; students: number; low: number;
};
type StudentRow = { id: string; leadId: string; studentName: string; phone: string; studentStatus: string | null };
type RecordRow = { leadId: string; date: string; status: string };

/**
 * Monthly attendance history.
 *  - no shiftId → one row per class: days held, attendance rate, students below 75%
 *  - shiftId    → that class's students and every mark for the month
 * Rates are attended ÷ days the student was marked, so joining mid-month isn't penalised.
 * Teachers only see their own students. One query per view.
 */
export async function GET(request: NextRequest) {
  const session = await getIronSession<SessionData>(request, NextResponse.next(), sessionOptions);
  if (!session.userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!["ADMIN", "TEACHER", "RECEPTIONIST"].includes(session.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const sp = new URL(request.url).searchParams;
  const month = sp.get("month") || "";
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return NextResponse.json({ error: "month (YYYY-MM) required" }, { status: 400 });
  const shiftId = sp.get("shiftId");
  const from = Prisma.sql`${`${month}-01`}::date`;
  const to = Prisma.sql`(${`${month}-01`}::date + interval '1 month')::date`;
  const isTeacher = session.role === "TEACHER";
  const mine = isTeacher
    ? Prisma.sql`AND a."leadId" IN (SELECT id FROM "Lead" WHERE "teacherId" = ${session.userId})`
    : Prisma.empty;

  if (!shiftId) {
    const classes = await prisma.$queryRaw<ClassRow[]>`
      WITH per AS (
        SELECT a."shiftId", a."leadId", count(*) AS marks,
               count(*) FILTER (WHERE a.status IN ('PRESENT', 'LATE')) AS attended
        FROM "Attendance" a
        WHERE a.date >= ${from} AND a.date < ${to} ${mine}
        GROUP BY 1, 2
      ), days AS (
        SELECT a."shiftId", count(DISTINCT a.date) AS days
        FROM "Attendance" a WHERE a.date >= ${from} AND a.date < ${to} ${mine}
        GROUP BY 1
      )
      SELECT s.id, s.name, s."startTime", s."endTime",
             COALESCE(d.days, 0)::int AS days,
             COALESCE(sum(p.marks), 0)::int AS marks,
             COALESCE(sum(p.attended), 0)::int AS attended,
             count(p."leadId")::int AS students,
             count(p."leadId") FILTER (WHERE p.attended::float / p.marks < ${LOW})::int AS low
      FROM "Shift" s
      LEFT JOIN per p ON p."shiftId" = s.id
      LEFT JOIN days d ON d."shiftId" = s.id
      WHERE s."isActive" = true OR p."leadId" IS NOT NULL
      GROUP BY s.id, d.days
      ${isTeacher ? Prisma.sql`HAVING count(p."leadId") > 0 OR s.id IN (
        SELECT DISTINCT "shiftId" FROM "Lead" WHERE "teacherId" = ${session.userId} AND "shiftId" IS NOT NULL)` : Prisma.empty}
      ORDER BY s."startTime", s.name`;
    return NextResponse.json({ month, low: LOW, classes });
  }

  const [shift, students, records] = await Promise.all([
    prisma.shift.findUnique({ where: { id: shiftId }, select: { id: true, name: true, startTime: true, endTime: true } }),
    // Current class members, plus anyone marked in this class this month (e.g. since completed or moved)
    prisma.$queryRaw<StudentRow[]>`
      SELECT l.id, l."leadId", l."studentName", l.phone, l."studentStatus"::text AS "studentStatus"
      FROM "Lead" l
      WHERE (l."shiftId" = ${shiftId} AND ${eligibleStudentsSql(session)})
         OR l.id IN (SELECT a."leadId" FROM "Attendance" a
                     WHERE a."shiftId" = ${shiftId} AND a.date >= ${from} AND a.date < ${to} ${mine})
      ORDER BY l."studentName"`,
    prisma.$queryRaw<RecordRow[]>`
      SELECT a."leadId", to_char(a.date, 'YYYY-MM-DD') AS date, a.status::text AS status
      FROM "Attendance" a
      WHERE a."shiftId" = ${shiftId} AND a.date >= ${from} AND a.date < ${to} ${mine}
      ORDER BY a.date`,
  ]);
  if (!shift) return NextResponse.json({ error: "Class not found" }, { status: 404 });

  const days = [...new Set(records.map((r) => r.date))].sort();
  return NextResponse.json({ month, low: LOW, shift, students, records, days });
}
