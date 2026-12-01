import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { Prisma } from "@prisma/client";
import { SessionData, sessionOptions } from "@/lib/session";
import { prisma } from "@/lib/db";
import { nepalToday } from "@/lib/nepalTime";
import { eligibleStudentsSql } from "@/lib/attendanceScope";

type Row = {
  id: string; name: string; startTime: string; endTime: string; days: string[];
  students: number; hold: number; marked: number; present: number; absent: number;
};

/**
 * Attendance board: every class with how far marking has got for a date (default today, Nepal time).
 * One query. Teachers only see classes that have their students, counted over their students.
 * On-hold students aren't counted in `students`/`marked` — they're listed separately on the sheet.
 */
export async function GET(request: NextRequest) {
  const session = await getIronSession<SessionData>(request, NextResponse.next(), sessionOptions);
  if (!session.userId || !["ADMIN", "TEACHER", "RECEPTIONIST"].includes(session.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const q = new URL(request.url).searchParams.get("date");
  const date = q && /^\d{4}-\d{2}-\d{2}$/.test(q) && !isNaN(Date.parse(q)) ? q : nepalToday();

  const rows = await prisma.$queryRaw<Row[]>`
    SELECT s.id, s.name, s."startTime", s."endTime", s.days,
           count(l.id) FILTER (WHERE l."studentStatus" IS NULL OR l."studentStatus"::text <> 'HOLD')::int AS students,
           count(l.id) FILTER (WHERE l."studentStatus"::text = 'HOLD')::int AS hold,
           count(a.id) FILTER (WHERE l."studentStatus" IS NULL OR l."studentStatus"::text <> 'HOLD')::int AS marked,
           count(a.id) FILTER (WHERE a.status IN ('PRESENT', 'LATE'))::int AS present,
           count(a.id) FILTER (WHERE a.status = 'ABSENT')::int AS absent
    FROM "Shift" s
    LEFT JOIN "Lead" l ON l."shiftId" = s.id AND ${eligibleStudentsSql(session)}
    LEFT JOIN "Attendance" a ON a."leadId" = l.id AND a."shiftId" = s.id AND a.date = ${date}::date
    WHERE s."isActive" = true
    GROUP BY s.id
    ${session.role === "TEACHER" ? Prisma.sql`HAVING count(l.id) > 0` : Prisma.empty}
    ORDER BY s."startTime", s.name`;

  // Class days are stored as "MON", "TUE", …; compare with the chosen date's weekday
  const weekday = new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" }).toUpperCase();
  const classes = rows.map((r) => ({
    ...r,
    runsToday: !r.days?.length || r.days.some((d) => d.trim().toUpperCase().slice(0, 3) === weekday),
  }));

  return NextResponse.json({ date, today: nepalToday(), weekday, classes });
}

