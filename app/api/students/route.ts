import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { subDays } from "date-fns";
import { Prisma } from "@prisma/client";
import { SessionData, sessionOptions } from "@/lib/session";
import { prisma } from "@/lib/db";

const CLASS_TYPES = ["IELTS_CLASS", "PTE_CLASS", "DATE_BOOKING"];
const STUDENT_STATUSES = ["ACTIVE", "TRIAL", "HOLD", "COMPLETE", "DROPPED"];

type Row = {
  id: string; leadId: string; studentName: string; phone: string; status: string; leadType: string;
  studentStatus: string | null; createdAt: Date; nextFollowUpAt: Date | null;
  teacherId: string | null; teacherName: string | null;
  shiftId: string | null; shiftName: string | null; startTime: string | null; endTime: string | null;
  totalFee: number | null; discount: number | null; paid: number;
  marked: number; attended: number; lastPresent: Date | null;
};

const escapeLike = (s: string) => s.replace(/[\\%_]/g, "\\$&");

/**
 * Class students (IELTS / PTE / Date Booking) with attendance and fee summaries.
 * Written as two SQL queries (list + counts, run in parallel) because the database is
 * remote and every extra round trip costs ~300 ms.
 * Admin sees every class student; reception sees students with a teacher or ones they added
 * (same rule as canViewLead); a teacher sees the students they teach or added, without fees.
 */
export async function GET(request: NextRequest) {
  const session = await getIronSession<SessionData>(request, NextResponse.next(), sessionOptions);
  if (!session.userId || !["ADMIN", "RECEPTIONIST", "TEACHER"].includes(session.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const sp = new URL(request.url).searchParams;
  const page = Math.max(1, Number(sp.get("page")) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(sp.get("pageSize")) || 25));
  const search = (sp.get("search") || "").trim();
  const leadType = sp.get("leadType") || "";
  const studentStatus = sp.get("studentStatus") || "";
  const shiftId = sp.get("shiftId") || "";
  const teacherId = sp.get("teacherId") || "";
  const isTeacher = session.role === "TEACHER";
  // "dues" | "no_teacher" | "no_shift" | "absent" (active/trial, not present in the last 7 days)
  const attention = sp.get("attention") || "";

  const conds: Prisma.Sql[] = [
    Prisma.sql`l."isArchived" = false`,
  ];
  // Teachers keep seeing every lead they can open (incl. ones they referred), as on their old page
  if (!isTeacher) conds.push(Prisma.sql`l."leadType"::text = ANY(${CLASS_TYPES})`);
  if (isTeacher) conds.push(Prisma.sql`(l."teacherId" = ${session.userId} OR l."createdById" = ${session.userId})`);
  if (session.role === "RECEPTIONIST") {
    conds.push(Prisma.sql`(l."teacherId" IS NOT NULL OR l."createdById" = ${session.userId})`);
  }
  if (search) {
    const like = `%${escapeLike(search)}%`;
    conds.push(Prisma.sql`(l."studentName" ILIKE ${like} OR l.phone LIKE ${like} OR l."leadId" ILIKE ${like})`);
  }
  if (CLASS_TYPES.includes(leadType)) conds.push(Prisma.sql`l."leadType"::text = ${leadType}`);
  if (shiftId) conds.push(Prisma.sql`l."shiftId" = ${shiftId}`);
  if (teacherId) conds.push(Prisma.sql`l."teacherId" = ${teacherId}`);
  if (attention === "no_teacher") conds.push(Prisma.sql`l."teacherId" IS NULL`);
  if (attention === "no_shift") conds.push(Prisma.sql`l."shiftId" IS NULL`);
  if (attention === "absent") {
    conds.push(Prisma.sql`(l."studentStatus"::text IN ('ACTIVE', 'TRIAL') AND NOT EXISTS (
      SELECT 1 FROM "Attendance" x WHERE x."leadId" = l.id AND x.status IN ('PRESENT', 'LATE')
        AND x.date >= ${subDays(new Date(), 7)}))`);
  }
  if (attention === "dues" && !isTeacher) {
    conds.push(Prisma.sql`(f.id IS NOT NULL AND f."totalFee" - f.discount
      - COALESCE((SELECT SUM(amount) FROM "Payment" WHERE "feeRecordId" = f.id), 0) > 0)`);
  }

  const tabWhere = Prisma.join(conds, " AND ");
  const listConds = [...conds];
  if (studentStatus === "NONE") listConds.push(Prisma.sql`l."studentStatus" IS NULL`);
  else if (STUDENT_STATUSES.includes(studentStatus)) listConds.push(Prisma.sql`l."studentStatus"::text = ${studentStatus}`);
  const listWhere = Prisma.join(listConds, " AND ");

  const since = subDays(new Date(), 30);

  const [rows, byStatus] = await Promise.all([
    prisma.$queryRaw<Row[]>`
      SELECT l.id, l."leadId", l."studentName", l.phone, l.status::text AS status, l."leadType"::text AS "leadType",
             l."studentStatus"::text AS "studentStatus", l."createdAt", l."nextFollowUpAt",
             t.id AS "teacherId", t.name AS "teacherName",
             s.id AS "shiftId", s.name AS "shiftName", s."startTime", s."endTime",
             f."totalFee", f.discount, COALESCE(p.paid, 0)::float AS paid,
             COALESCE(a.marked, 0)::int AS marked, COALESCE(a.attended, 0)::int AS attended, a."lastPresent"
      FROM "Lead" l
      LEFT JOIN "User" t ON t.id = l."teacherId"
      LEFT JOIN "Shift" s ON s.id = l."shiftId"
      LEFT JOIN "FeeRecord" f ON f."leadId" = l.id
      LEFT JOIN LATERAL (SELECT SUM(amount) AS paid FROM "Payment" WHERE "feeRecordId" = f.id) p ON true
      LEFT JOIN LATERAL (
        SELECT count(*) AS marked,
               count(*) FILTER (WHERE status IN ('PRESENT', 'LATE')) AS attended,
               max(date) FILTER (WHERE status IN ('PRESENT', 'LATE')) AS "lastPresent"
        FROM "Attendance" WHERE "leadId" = l.id AND date >= ${since}
      ) a ON true
      WHERE ${listWhere}
      ORDER BY l."studentStatus" ASC NULLS LAST, l."studentName" ASC
      LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`,
    prisma.$queryRaw<{ studentStatus: string | null; n: number }[]>`
      SELECT l."studentStatus"::text AS "studentStatus", count(*)::int AS n
      FROM "Lead" l
      LEFT JOIN "FeeRecord" f ON f."leadId" = l.id
      WHERE ${tabWhere}
      GROUP BY 1`,
  ]);

  const counts: Record<string, number> = { ALL: 0, NONE: 0 };
  for (const s of STUDENT_STATUSES) counts[s] = 0;
  for (const r of byStatus) {
    counts[r.studentStatus ?? "NONE"] = r.n;
    counts.ALL += r.n;
  }
  const total = studentStatus && studentStatus in counts ? counts[studentStatus] : counts.ALL;

  const data = rows.map((r) => {
    const net = r.totalFee !== null ? r.totalFee - (r.discount ?? 0) : null;
    return {
      id: r.id, leadId: r.leadId, studentName: r.studentName, phone: r.phone,
      status: r.status, leadType: r.leadType, studentStatus: r.studentStatus,
      createdAt: r.createdAt, nextFollowUpAt: r.nextFollowUpAt,
      teacher: r.teacherId ? { id: r.teacherId, name: r.teacherName } : null,
      shift: r.shiftId ? { id: r.shiftId, name: r.shiftName, startTime: r.startTime, endTime: r.endTime } : null,
      attendance: { marked: r.marked, attended: r.attended, lastPresent: r.lastPresent },
      fee: !isTeacher && net !== null ? { net, paid: r.paid, balance: Math.round((net - r.paid) * 100) / 100 } : null,
    };
  });

  return NextResponse.json({
    data, total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)), counts,
  });
}
