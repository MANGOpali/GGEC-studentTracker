import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { startOfMonth } from "date-fns";
import { nepalDayBounds } from "@/lib/nepalTime";
import { SessionData, sessionOptions } from "@/lib/session";
import { prisma } from "@/lib/db";
import { PIPELINE_STEPS, WON_STATUSES, LOST_STATUSES, FOLLOWUP_EXCLUDED_STATUSES } from "@/lib/leadStages";

type WorkloadRow = { counsellorId: string | null; active: number; unassignedStudyAbroad: number; overdue: number; dueToday: number; wonThisMonth: number };

// Admin-only dashboard extras: study-abroad pipeline, unassigned leads, counsellor workload.
// Three queries in parallel (one round trip) instead of seven.
export async function GET(request: NextRequest) {
  const session = await getIronSession<SessionData>(request, NextResponse.next(), sessionOptions);
  if (!session.userId || session.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const now = new Date();
    const { todayStart, todayEnd } = nepalDayBounds(now); // office day in Nepal time
  const monthStart = startOfMonth(now);
  const closed = [...WON_STATUSES, ...LOST_STATUSES];
  const won = [...WON_STATUSES];
  const excluded = [...FOLLOWUP_EXCLUDED_STATUSES];

  const [byStatus, counsellors, workload] = await Promise.all([
    prisma.lead.groupBy({
      by: ["status"],
      where: { isArchived: false, leadType: "STUDY_ABROAD" },
      _count: { _all: true },
    }),
    prisma.user.findMany({
      where: { role: "COUNSELLOR", isActive: true },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    // One row per counsellor (NULL = unassigned)
    prisma.$queryRaw<WorkloadRow[]>`
      SELECT l."assignedCounsellorId" AS "counsellorId",
        count(*) FILTER (WHERE l.status::text <> ALL(${closed}))::int AS active,
        -- unassigned only matters for study abroad; class leads go to teachers
        count(*) FILTER (WHERE l.status::text <> ALL(${closed}) AND l."leadType" = 'STUDY_ABROAD')::int AS "unassignedStudyAbroad",
        count(*) FILTER (WHERE l."nextFollowUpAt" < ${todayStart} AND l.status::text <> ALL(${excluded}))::int AS overdue,
        count(*) FILTER (WHERE l."nextFollowUpAt" BETWEEN ${todayStart} AND ${todayEnd}
                           AND l.status::text <> ALL(${excluded}))::int AS "dueToday",
        -- won this month = currently in a won status and last updated this month
        count(*) FILTER (WHERE l.status::text = ANY(${won}) AND l."updatedAt" >= ${monthStart})::int AS "wonThisMonth"
      FROM "Lead" l
      WHERE l."isArchived" = false
      GROUP BY l."assignedCounsellorId"`,
  ]);

  const statusCount = new Map(byStatus.map((r) => [r.status as string, r._count._all]));
  const pipeline = PIPELINE_STEPS.map((step) => ({
    label: step.label,
    statuses: step.statuses,
    count: step.statuses.reduce((sum, s) => sum + (statusCount.get(s) ?? 0), 0),
  }));

  const byCounsellor = new Map(workload.map((w) => [w.counsellorId, w]));
  const unassigned = byCounsellor.get(null)?.unassignedStudyAbroad ?? 0;
  const team = counsellors.map((c) => {
    const w = byCounsellor.get(c.id);
    return {
      id: c.id,
      name: c.name,
      active: w?.active ?? 0,
      overdue: w?.overdue ?? 0,
      dueToday: w?.dueToday ?? 0,
      wonThisMonth: w?.wonThisMonth ?? 0,
    };
  });

  return NextResponse.json({ pipeline, unassigned, team });
}
