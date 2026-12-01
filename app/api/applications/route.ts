import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { Prisma } from "@prisma/client";
import { SessionData, sessionOptions } from "@/lib/session";
import { prisma } from "@/lib/db";
import { APPLICATION_STATUS_KEYS } from "@/lib/applications";

type Row = {
  id: string; status: string; universityName: string; course: string | null; intake: string | null;
  appliedAt: Date | null; decisionAt: Date | null; notes: string | null; updatedAt: Date;
  leadDbId: string; leadId: string; studentName: string; phone: string; country: string | null; counsellor: string | null;
};

const escapeLike = (s: string) => s.replace(/[\\%_]/g, "\\$&");

/**
 * All university applications across leads, for the Applications page.
 * Counsellors see applications on their leads (assigned or created); admin sees all.
 * ?status=KEY | active | action, ?search=. Two queries in parallel (list + counts).
 */
export async function GET(request: NextRequest) {
  const session = await getIronSession<SessionData>(request, NextResponse.next(), sessionOptions);
  if (!session.userId || (session.role !== "COUNSELLOR" && session.role !== "ADMIN")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const sp = new URL(request.url).searchParams;
  const status = sp.get("status") || "";
  const search = (sp.get("search") || "").trim();
  const counsellorId = session.role === "ADMIN" ? sp.get("counsellorId") || "" : "";

  const base: Prisma.Sql[] = [Prisma.sql`l."isArchived" = false`];
  if (session.role === "COUNSELLOR") {
    base.push(Prisma.sql`(l."assignedCounsellorId" = ${session.userId} OR l."createdById" = ${session.userId})`);
  }
  if (counsellorId) base.push(Prisma.sql`l."assignedCounsellorId" = ${counsellorId}`);
  if (search) {
    const like = `%${escapeLike(search)}%`;
    base.push(Prisma.sql`(l."studentName" ILIKE ${like} OR l.phone LIKE ${like} OR l."leadId" ILIKE ${like}
      OR ap."universityName" ILIKE ${like} OR ap.course ILIKE ${like})`);
  }
  const stale = new Date(Date.now() - 21 * 86_400_000);
  const list = [...base];
  if ((APPLICATION_STATUS_KEYS as readonly string[]).includes(status)) list.push(Prisma.sql`ap.status::text = ${status}`);
  else if (status === "active") list.push(Prisma.sql`ap.status::text NOT IN ('REJECTED', 'WITHDRAWN')`);
  else if (status === "action") {
    list.push(Prisma.sql`(ap.status::text IN ('CONDITIONAL_OFFER', 'UNCONDITIONAL_OFFER')
      OR (ap.status::text = 'APPLIED' AND COALESCE(ap."appliedAt", ap."updatedAt") < ${stale}))`);
  }

  const [rows, counts] = await Promise.all([
    prisma.$queryRaw<Row[]>`
      SELECT ap.id, ap.status::text AS status, ap."universityName", ap.course, ap.intake, ap."appliedAt", ap."decisionAt",
             ap.notes, ap."updatedAt",
             l.id AS "leadDbId", l."leadId", l."studentName", l.phone, c.name AS country, u.name AS counsellor
      FROM "LeadApplication" ap
      JOIN "Lead" l ON l.id = ap."leadId"
      LEFT JOIN "Country" c ON c.id = l."countryId"
      LEFT JOIN "User" u ON u.id = l."assignedCounsellorId"
      WHERE ${Prisma.join(list, " AND ")}
      ORDER BY ap."updatedAt" DESC
      LIMIT 300`,
    prisma.$queryRaw<{ status: string; n: number; action: number }[]>`
      SELECT ap.status::text AS status, count(*)::int AS n,
             count(*) FILTER (WHERE ap.status::text IN ('CONDITIONAL_OFFER', 'UNCONDITIONAL_OFFER')
               OR (ap.status::text = 'APPLIED' AND COALESCE(ap."appliedAt", ap."updatedAt") < ${stale}))::int AS action
      FROM "LeadApplication" ap
      JOIN "Lead" l ON l.id = ap."leadId"
      WHERE ${Prisma.join(base, " AND ")}
      GROUP BY 1`,
  ]);

  const byStatus: Record<string, number> = {};
  let all = 0, action = 0, active = 0;
  for (const c of counts) {
    byStatus[c.status] = c.n;
    all += c.n;
    action += c.action;
    if (c.status !== "REJECTED" && c.status !== "WITHDRAWN") active += c.n;
  }
  return NextResponse.json({ data: rows, counts: { all, active, action, ...byStatus } });
}
