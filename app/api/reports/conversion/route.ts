import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { subDays, startOfWeek, subWeeks } from "date-fns";
import { SessionData, sessionOptions } from "@/lib/session";
import { prisma } from "@/lib/db";
import { WON_STATUSES, LOST_STATUSES } from "@/lib/leadStages";

type Row = { key: string | null; name: string | null; total: number; contacted: number; won: number; lost: number; avgHoursToFirstTouch: number | null };
type WeekRow = { week: Date; newLeads: number; won: number };

/**
 * Conversion report (admin): which sources and counsellors turn leads into wins,
 * how fast leads get a first touch, and an 8-week trend. Three SQL queries in parallel.
 * ?days=30|90|365 limits to leads created in that window (default: all time).
 */
export async function GET(request: NextRequest) {
  const session = await getIronSession<SessionData>(request, NextResponse.next(), sessionOptions);
  if (!session.userId || session.role !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const days = Number(new URL(request.url).searchParams.get("days")) || 0;
  const since = days > 0 ? subDays(new Date(), days) : new Date(0);
  const won = [...WON_STATUSES];
  const lost = [...LOST_STATUSES];
  const trendStart = startOfWeek(subWeeks(new Date(), 7), { weekStartsOn: 1 }); // Monday, like date_trunc

  // First "touch" = first call logged or first status change after the lead was created
  const firstTouch = (alias: string) => `
    LEFT JOIN LATERAL (
      SELECT min(a."createdAt") AS at FROM "LeadActivity" a
      WHERE a."leadId" = ${alias}.id AND a.action IN ('LOG_CALL', 'CHANGE_STATUS')
    ) ft ON true`;

  const [bySource, byCounsellor, weekly] = await Promise.all([
    prisma.$queryRawUnsafe<Row[]>(`
      SELECT s.id AS key, s.name,
        count(*)::int AS total,
        count(*) FILTER (WHERE l.status <> 'NEW')::int AS contacted,
        count(*) FILTER (WHERE l.status::text = ANY($1))::int AS won,
        count(*) FILTER (WHERE l.status::text = ANY($2))::int AS lost,
        avg(EXTRACT(EPOCH FROM (ft.at - l."createdAt")) / 3600)::float AS "avgHoursToFirstTouch"
      FROM "Lead" l
      JOIN "LeadSource" s ON s.id = l."sourceId"
      ${firstTouch("l")}
      WHERE l."isArchived" = false AND l."createdAt" >= $3
      GROUP BY s.id, s.name
      ORDER BY total DESC`, won, lost, since),
    prisma.$queryRawUnsafe<Row[]>(`
      SELECT u.id AS key, u.name,
        count(*)::int AS total,
        count(*) FILTER (WHERE l.status <> 'NEW')::int AS contacted,
        count(*) FILTER (WHERE l.status::text = ANY($1))::int AS won,
        count(*) FILTER (WHERE l.status::text = ANY($2))::int AS lost,
        avg(EXTRACT(EPOCH FROM (ft.at - l."createdAt")) / 3600)::float AS "avgHoursToFirstTouch"
      FROM "Lead" l
      LEFT JOIN "User" u ON u.id = l."assignedCounsellorId"
      ${firstTouch("l")}
      WHERE l."isArchived" = false AND l."createdAt" >= $3 AND l."leadType" = 'STUDY_ABROAD'
      GROUP BY u.id, u.name
      ORDER BY total DESC`, won, lost, since),
    prisma.$queryRawUnsafe<WeekRow[]>(`
      WITH weeks AS (
        SELECT generate_series(date_trunc('week', $1::timestamp), date_trunc('week', now()::timestamp), interval '1 week') AS week
      )
      SELECT w.week,
        (SELECT count(*)::int FROM "Lead" l
          WHERE l."isArchived" = false AND l."createdAt" >= w.week AND l."createdAt" < w.week + interval '1 week') AS "newLeads",
        (SELECT count(DISTINCT a."leadId")::int FROM "LeadActivity" a
          WHERE a.action = 'CHANGE_STATUS' AND a.metadata->>'to' = ANY($2)
            AND a."createdAt" >= w.week AND a."createdAt" < w.week + interval '1 week') AS won
      FROM weeks w
      ORDER BY w.week`, trendStart, won),
  ]);

  const shape = (rows: Row[]) => rows.map((r) => ({
    key: r.key,
    name: r.name ?? "Unassigned",
    total: r.total,
    contacted: r.contacted,
    won: r.won,
    lost: r.lost,
    contactRate: r.total ? Math.round((r.contacted / r.total) * 100) : 0,
    winRate: r.total ? Math.round((r.won / r.total) * 1000) / 10 : 0,
    avgHoursToFirstTouch: r.avgHoursToFirstTouch === null ? null : Math.round(r.avgHoursToFirstTouch * 10) / 10,
  }));

  return NextResponse.json({ bySource: shape(bySource), byCounsellor: shape(byCounsellor), weekly });
}
