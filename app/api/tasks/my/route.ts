import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { Prisma } from "@prisma/client";
import { SessionData, sessionOptions } from "@/lib/session";
import { prisma } from "@/lib/db";

async function getSession(req: NextRequest) {
  const res = NextResponse.next();
  return getIronSession<SessionData>(req, res, sessionOptions);
}

type Row = {
  id: string; title: string; description: string | null; status: string; priority: string;
  dueDate: Date | null; completedAt: Date | null; createdAt: Date; updatedAt: Date;
  leadId: string; assignedToId: string; createdById: string;
  l_id: string; l_leadId: string; l_name: string; l_phone: string;
  cb_name: string | null; at_name: string | null;
};

const TASK_STATUSES = ["PENDING", "IN_PROGRESS", "DONE"];

// Polled every 30s by the dashboard widget, so it must be cheap: two joined queries
// in parallel (one round trip) instead of nested includes fetched level by level.
function selectTasks(where: Prisma.Sql, orderBy: Prisma.Sql, limit: number) {
  return prisma.$queryRaw<Row[]>`
    SELECT t.id, t.title, t.description, t.status::text AS status, t.priority::text AS priority,
           t."dueDate", t."completedAt", t."createdAt", t."updatedAt",
           t."leadId", t."assignedToId", t."createdById",
           l.id AS l_id, l."leadId" AS "l_leadId", l."studentName" AS l_name, l.phone AS l_phone,
           cb.name AS cb_name, at.name AS at_name
    FROM "LeadTask" t
    JOIN "Lead" l ON l.id = t."leadId"
    LEFT JOIN "User" cb ON cb.id = t."createdById"
    LEFT JOIN "User" at ON at.id = t."assignedToId"
    WHERE ${where}
    ORDER BY ${orderBy}
    LIMIT ${limit}`;
}

function shape(r: Row) {
  return {
    id: r.id, title: r.title, description: r.description, status: r.status, priority: r.priority,
    dueDate: r.dueDate, completedAt: r.completedAt, createdAt: r.createdAt, updatedAt: r.updatedAt,
    leadId: r.leadId, assignedToId: r.assignedToId, createdById: r.createdById,
    lead: { id: r.l_id, leadId: r.l_leadId, studentName: r.l_name, phone: r.l_phone },
    createdBy: { id: r.createdById, name: r.cb_name ?? "—" },
    assignedTo: { id: r.assignedToId, name: r.at_name ?? "—" },
  };
}

export async function GET(request: NextRequest) {
  const session = await getSession(request);
  if (!session.userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const statusFilter = new URL(request.url).searchParams.get("status") || "";
  const statusCond = TASK_STATUSES.includes(statusFilter)
    ? Prisma.sql`t.status::text = ${statusFilter}`
    : Prisma.sql`t.status <> 'DONE'`;
  const canAssignOut = session.role === "ADMIN" || session.role === "COUNSELLOR" || session.role === "RECEPTIONIST";

  const [tasks, assignedOut] = await Promise.all([
    // Tasks assigned to me — HIGH first, then soonest due (nulls last, as Prisma did), newest
    selectTasks(
      Prisma.sql`t."assignedToId" = ${session.userId} AND ${statusCond}`,
      Prisma.sql`t.priority DESC, t."dueDate" ASC NULLS LAST, t."createdAt" DESC`,
      20,
    ),
    // Tasks I created for others (so I can track completion)
    canAssignOut
      ? selectTasks(
          Prisma.sql`t."createdById" = ${session.userId} AND t."assignedToId" <> ${session.userId}`,
          Prisma.sql`t.status ASC, t."createdAt" DESC`,
          30,
        )
      : Promise.resolve([] as Row[]),
  ]);

  return NextResponse.json({ tasks: tasks.map(shape), assignedOut: assignedOut.map(shape) });
}
