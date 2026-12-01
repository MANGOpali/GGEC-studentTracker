import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { Prisma } from "@prisma/client";
import { SessionData, sessionOptions } from "@/lib/session";
import { prisma } from "@/lib/db";
import { STALE_NEW_HOURS } from "@/lib/leadStages";
import { followUpActiveSql } from "@/lib/leadQuery";
import { startOfMonth, endOfMonth, subHours } from "date-fns";
import { nepalDayBounds } from "@/lib/nepalTime";

type Stats = Record<
  | "totalLeads" | "todaysLeads" | "newLeads" | "staleNew" | "followUpsDueToday" | "overdueFollowUps"
  | "counsellingCompleted" | "applications" | "visaProcess" | "visaGranted" | "enrolled"
  | "ieltsLeads" | "pteLeads" | "dateBookingLeads" | "ieltsInClass" | "pteInClass" | "bookingsConfirmed",
  number
>;

// All dashboard KPIs in ONE query (FILTER clauses) — the database is remote, so
// 16 separate counts cost far more in round trips than the counting itself.
export async function GET(request: NextRequest) {
  const session = await getIronSession<SessionData>(request, NextResponse.next(), sessionOptions);
  if (!session.userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const now = new Date();
    const { todayStart, todayEnd } = nepalDayBounds(now); // office day in Nepal time
  const monthStart = startOfMonth(now);
  const monthEnd = endOfMonth(now);
  const uid = session.userId;
  const active = followUpActiveSql();
  const staleBefore = subHours(now, STALE_NEW_HOURS);

  const roleFilter =
    session.role === "COUNSELLOR"
      ? Prisma.sql`(l."assignedCounsellorId" = ${uid} OR l."createdById" = ${uid})`
      : session.role === "RECEPTIONIST"
      ? Prisma.sql`l."createdById" = ${uid}`
      : session.role === "TEACHER"
      ? Prisma.sql`(l."teacherId" = ${uid} OR l."createdById" = ${uid})`
      : Prisma.sql`true`;
  // Follow-up counts match the Follow-ups page: reception also works class students with a teacher
  const followScope =
    session.role === "RECEPTIONIST"
      ? Prisma.sql`(l."createdById" = ${uid} OR (l."leadType" <> 'STUDY_ABROAD' AND l."teacherId" IS NOT NULL))`
      : roleFilter;

  const [[stats], [follow]] = await Promise.all([
    prisma.$queryRaw<Stats[]>`
    SELECT
      count(*)::int AS "totalLeads",
      count(*) FILTER (WHERE l."createdAt" BETWEEN ${todayStart} AND ${todayEnd})::int AS "todaysLeads",
      count(*) FILTER (WHERE l.status = 'NEW')::int AS "newLeads",
      count(*) FILTER (WHERE l.status = 'NEW' AND l."createdAt" < ${staleBefore})::int AS "staleNew",
      -- counselling actually completed this month, from the activity log
      count(*) FILTER (WHERE EXISTS (
        SELECT 1 FROM "LeadActivity" a
        WHERE a."leadId" = l.id
          AND a."createdAt" BETWEEN ${monthStart} AND ${monthEnd}
          AND (a.action = 'COMPLETE_COUNSELLING'
               OR (a.action = 'CHANGE_STATUS' AND a.metadata->>'to' = 'COUNSELLING_COMPLETED'))
      ))::int AS "counsellingCompleted",
      count(*) FILTER (WHERE l.status IN ('APPLICATION_STARTED', 'APPLICATION_SUBMITTED', 'OFFER_RECEIVED'))::int AS "applications",
      count(*) FILTER (WHERE l.status = 'VISA_PROCESS')::int AS "visaProcess",
      count(*) FILTER (WHERE l.status = 'VISA_GRANTED')::int AS "visaGranted",
      count(*) FILTER (WHERE l.status = 'ENROLLED')::int AS "enrolled",
      count(*) FILTER (WHERE l."leadType" = 'IELTS_CLASS')::int AS "ieltsLeads",
      count(*) FILTER (WHERE l."leadType" = 'PTE_CLASS')::int AS "pteLeads",
      count(*) FILTER (WHERE l."leadType" = 'DATE_BOOKING')::int AS "dateBookingLeads",
      count(*) FILTER (WHERE l."leadType" = 'IELTS_CLASS' AND l.status = 'IN_CLASS')::int AS "ieltsInClass",
      count(*) FILTER (WHERE l."leadType" = 'PTE_CLASS' AND l.status = 'IN_CLASS')::int AS "pteInClass",
      count(*) FILTER (WHERE l."leadType" = 'DATE_BOOKING' AND l.status = 'CONFIRMED')::int AS "bookingsConfirmed"
    FROM "Lead" l
    WHERE l."isArchived" = false AND ${roleFilter}`,
    prisma.$queryRaw<{ followUpsDueToday: number; overdueFollowUps: number }[]>`
      SELECT
        count(*) FILTER (WHERE l."nextFollowUpAt" BETWEEN ${todayStart} AND ${todayEnd})::int AS "followUpsDueToday",
        count(*) FILTER (WHERE l."nextFollowUpAt" < ${todayStart})::int AS "overdueFollowUps"
      FROM "Lead" l
      WHERE l."isArchived" = false AND l."nextFollowUpAt" <= ${todayEnd} AND ${followScope} AND ${active}`,
  ]);

  return NextResponse.json({ ...stats, ...follow });
}
