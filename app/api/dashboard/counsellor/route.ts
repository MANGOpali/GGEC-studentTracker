import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { Prisma } from "@prisma/client";
import { SessionData, sessionOptions } from "@/lib/session";
import { prisma } from "@/lib/db";
import { WON_STATUSES, LOST_STATUSES, FOLLOWUP_EXCLUDED_STATUSES } from "@/lib/leadStages";
import { nepalDayBounds, nepalDayRange, nepalToday } from "@/lib/nepalTime";

type Results = {
  newThisMonth: number; wonThisMonth: number;
  cohort: number; cohortWon: number; cohortLost: number; avgHoursToFirstTouch: number | null;
};
type Call = {
  id: string; leadId: string; studentName: string; phone: string; status: string; leadType: string;
  nextFollowUpAt: Date; lastContactedAt: Date | null; country: string | null;
};
type AppRow = {
  id: string; status: string; universityName: string; course: string | null; intake: string | null;
  appliedAt: Date | null; updatedAt: Date; leadDbId: string; studentName: string;
};

/**
 * Counsellor dashboard extras (KPIs come from /api/dashboard/stats):
 * calls to make (overdue + due today), this month's results, and applications needing action.
 * Three queries in parallel — one round trip. "My" leads = assigned to me or created by me.
 */
export async function GET(request: NextRequest) {
  const session = await getIronSession<SessionData>(request, NextResponse.next(), sessionOptions);
  if (!session.userId || session.role !== "COUNSELLOR") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const me = session.userId;
  const mine = Prisma.sql`(l."assignedCounsellorId" = ${me} OR l."createdById" = ${me}) AND l."isArchived" = false`;

  const { todayEnd } = nepalDayBounds();
  const monthStart = nepalDayRange(`${nepalToday().slice(0, 7)}-01`).start;
  const cohortSince = new Date(Date.now() - 90 * 86_400_000);
  const won = [...WON_STATUSES], lost = [...LOST_STATUSES], excluded = [...FOLLOWUP_EXCLUDED_STATUSES];
  const staleApplied = new Date(Date.now() - 21 * 86_400_000);

  const [[results], calls, apps] = await Promise.all([
    prisma.$queryRaw<Results[]>`
      SELECT
        count(*) FILTER (WHERE l."createdAt" >= ${monthStart})::int AS "newThisMonth",
        count(*) FILTER (WHERE EXISTS (
          SELECT 1 FROM "LeadActivity" a WHERE a."leadId" = l.id AND a.action = 'CHANGE_STATUS'
            AND a.metadata->>'to' = ANY(${won}) AND a."createdAt" >= ${monthStart}))::int AS "wonThisMonth",
        count(*) FILTER (WHERE l."createdAt" >= ${cohortSince} AND l."leadType" = 'STUDY_ABROAD')::int AS cohort,
        count(*) FILTER (WHERE l."createdAt" >= ${cohortSince} AND l."leadType" = 'STUDY_ABROAD' AND l.status::text = ANY(${won}))::int AS "cohortWon",
        count(*) FILTER (WHERE l."createdAt" >= ${cohortSince} AND l."leadType" = 'STUDY_ABROAD' AND l.status::text = ANY(${lost}))::int AS "cohortLost",
        avg(EXTRACT(EPOCH FROM (ft.at - l."createdAt")) / 3600) FILTER (WHERE l."createdAt" >= ${cohortSince})::float AS "avgHoursToFirstTouch"
      FROM "Lead" l
      LEFT JOIN LATERAL (
        SELECT min(a."createdAt") AS at FROM "LeadActivity" a
        WHERE a."leadId" = l.id AND a.action IN ('LOG_CALL', 'CHANGE_STATUS')
      ) ft ON true
      WHERE ${mine}`,
    prisma.$queryRaw<Call[]>`
      SELECT l.id, l."leadId", l."studentName", l.phone, l.status::text AS status, l."leadType"::text AS "leadType",
             l."nextFollowUpAt", l."lastContactedAt", c.name AS country
      FROM "Lead" l
      LEFT JOIN "Country" c ON c.id = l."countryId"
      WHERE ${mine} AND l."nextFollowUpAt" <= ${todayEnd} AND l.status::text <> ALL(${excluded})
      ORDER BY l."nextFollowUpAt" ASC
      LIMIT 15`,
    prisma.$queryRaw<AppRow[]>`
      SELECT ap.id, ap.status::text AS status, ap."universityName", ap.course, ap.intake, ap."appliedAt", ap."updatedAt",
             l.id AS "leadDbId", l."studentName"
      FROM "LeadApplication" ap
      JOIN "Lead" l ON l.id = ap."leadId"
      WHERE ${mine}`,
  ]);

  const byStatus: Record<string, number> = {};
  for (const a of apps) byStatus[a.status] = (byStatus[a.status] ?? 0) + 1;
  // Needs action: offers to respond to, and applications with no decision for 3+ weeks
  const needsAction = apps
    .filter((a) => a.status === "CONDITIONAL_OFFER" || a.status === "UNCONDITIONAL_OFFER" ||
      (a.status === "APPLIED" && (a.appliedAt ?? a.updatedAt) < staleApplied))
    .sort((a, b) => a.updatedAt.getTime() - b.updatedAt.getTime())
    .slice(0, 6)
    .map((a) => ({ ...a, reason: a.status === "APPLIED" ? "No decision for 3+ weeks" : a.status === "CONDITIONAL_OFFER" ? "Meet offer conditions" : "Pay deposit / accept offer" }));

  const decided = results.cohortWon + results.cohortLost;
  return NextResponse.json({
    results: {
      newThisMonth: results.newThisMonth,
      wonThisMonth: results.wonThisMonth,
      winRate: decided ? Math.round((results.cohortWon / decided) * 100) : null,
      decided,
      avgHoursToFirstTouch: results.avgHoursToFirstTouch === null ? null : Math.round(results.avgHoursToFirstTouch * 10) / 10,
    },
    calls,
    applications: { total: apps.length, byStatus, needsAction },
  });
}
