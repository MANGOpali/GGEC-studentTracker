import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { SessionData, sessionOptions } from "@/lib/session";
import { prisma } from "@/lib/db";
import { activateAttendingStudents } from "@/services/studentStatusService";
import { nepalToday } from "@/lib/nepalTime";
import { eligibleStudentsSql } from "@/lib/attendanceScope";

const MARKS = ["PRESENT", "ABSENT", "LATE", "EXCUSED"] as const;
const ROLES = ["ADMIN", "TEACHER", "RECEPTIONIST"];
const isDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s));

async function getSession(req: NextRequest) {
  return getIronSession<SessionData>(req, NextResponse.next(), sessionOptions);
}

type SheetRow = {
  id: string; leadId: string; studentName: string; phone: string; studentStatus: string | null; leadType: string;
  mark: string | null; notes: string | null;
  marked: number; attended: number; lastPresent: Date | null; absentStreak: number;
};

/**
 * Class sheet for one shift and date: each student with today's mark and their recent record
 * (last 30 days before this date, current run of absences). One query.
 * Teachers only get their own students.
 */
export async function GET(request: NextRequest) {
  const session = await getSession(request);
  if (!session.userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!ROLES.includes(session.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const sp = new URL(request.url).searchParams;
  const shiftId = sp.get("shiftId");
  const date = sp.get("date");
  if (!shiftId || !isDate(date)) return NextResponse.json({ error: "shiftId and date (YYYY-MM-DD) required" }, { status: 400 });

  const [shift, rows] = await Promise.all([
    prisma.shift.findUnique({ where: { id: shiftId }, select: { id: true, name: true, startTime: true, endTime: true, days: true } }),
    prisma.$queryRaw<SheetRow[]>`
      SELECT l.id, l."leadId", l."studentName", l.phone, l."studentStatus"::text AS "studentStatus", l."leadType"::text AS "leadType",
             a.status::text AS mark, a.notes,
             COALESCE(st.marked, 0)::int AS marked, COALESCE(st.attended, 0)::int AS attended, st."lastPresent",
             (SELECT count(*) FROM "Attendance" x
               WHERE x."leadId" = l.id AND x.status = 'ABSENT' AND x.date < ${date}::date
                 AND x.date > COALESCE(st."lastPresent", ${date}::date - 30))::int AS "absentStreak"
      FROM "Lead" l
      LEFT JOIN "Attendance" a ON a."leadId" = l.id AND a."shiftId" = ${shiftId} AND a.date = ${date}::date
      LEFT JOIN LATERAL (
        SELECT count(*) AS marked,
               count(*) FILTER (WHERE status IN ('PRESENT', 'LATE')) AS attended,
               max(date) FILTER (WHERE status IN ('PRESENT', 'LATE')) AS "lastPresent"
        FROM "Attendance" WHERE "leadId" = l.id AND date >= ${date}::date - 30 AND date < ${date}::date
      ) st ON true
      WHERE l."shiftId" = ${shiftId} AND ${eligibleStudentsSql(session)}
      ORDER BY l."studentName" ASC`,
  ]);
  if (!shift) return NextResponse.json({ error: "Shift not found" }, { status: 404 });

  return NextResponse.json({ shift, date, students: rows });
}

/**
 * Save marks. Body: { records: [{ leadId, shiftId, date, status }] } where status is
 * PRESENT | ABSENT | LATE | EXCUSED, or CLEAR to remove a mark. The sheet auto-saves
 * small batches as the user taps. Teachers may only mark their own students.
 */
export async function POST(request: NextRequest) {
  const session = await getSession(request);
  if (!session.userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!ROLES.includes(session.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = await request.json().catch(() => null);
  const records = body?.records;
  if (!Array.isArray(records) || records.length === 0 || records.length > 300) {
    return NextResponse.json({ error: "records array (1–300) required" }, { status: 400 });
  }
  const today = nepalToday();
  type Rec = { leadId: string; shiftId: string; date: string; status: (typeof MARKS)[number] | "CLEAR"; notes?: string };
  for (const r of records as Rec[]) {
    if (typeof r?.leadId !== "string" || typeof r.shiftId !== "string" || !isDate(r.date)) {
      return NextResponse.json({ error: "Each record needs leadId, shiftId and date" }, { status: 400 });
    }
    if (r.status !== "CLEAR" && !MARKS.includes(r.status)) return NextResponse.json({ error: `Invalid status ${r.status}` }, { status: 400 });
    if (r.date > today) return NextResponse.json({ error: "Can't mark attendance for a future date" }, { status: 400 });
  }
  const recs = records as Rec[];

  if (session.role === "TEACHER") {
    const ids = [...new Set(recs.map((r) => r.leadId))];
    const mine = await prisma.lead.count({ where: { id: { in: ids }, teacherId: session.userId } });
    if (mine !== ids.length) return NextResponse.json({ error: "You can only mark your own students" }, { status: 403 });
  }

  const ops = recs.map((r) => {
    const key = { leadId: r.leadId, shiftId: r.shiftId, date: new Date(r.date) };
    return r.status === "CLEAR"
      ? prisma.attendance.deleteMany({ where: key })
      : prisma.attendance.upsert({
          where: { leadId_shiftId_date: key },
          update: { status: r.status, notes: r.notes ?? null, markedById: session.userId },
          create: { ...key, status: r.status, notes: r.notes ?? null, markedById: session.userId },
        });
  });
  await prisma.$transaction(ops);

  // Attending students become Active automatically (from Not set / Hold)
  const presentIds = [...new Set(recs.filter((r) => r.status === "PRESENT" || r.status === "LATE").map((r) => r.leadId))];
  const activated = presentIds.length
    ? await activateAttendingStudents(presentIds, session.userId).catch((e) => { console.error("Auto-activate failed:", e); return 0; })
    : 0;

  return NextResponse.json({ ok: true, count: recs.length, activated });
}
