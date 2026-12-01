import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { SessionData, sessionOptions } from "@/lib/session";
import { prisma } from "@/lib/db";
import { buildLeadListWhere, stageWhere, UNASSIGNED_WHERE } from "@/lib/leadQuery";
import { LEAD_STAGES, WON_STATUSES, LOST_STATUSES } from "@/lib/leadStages";

const LEAD_TYPES = ["STUDY_ABROAD", "IELTS_CLASS", "PTE_CLASS", "DATE_BOOKING"] as const;
const WON = new Set<string>(WON_STATUSES);
const LOST = new Set<string>(LOST_STATUSES);

// Counts for the lead-list tabs and stage chips, honouring every other active filter.
// Status-based stages are derived from one groupBy, so this is 6 parallel queries.
export async function GET(request: NextRequest) {
  const session = await getIronSession<SessionData>(request, NextResponse.next(), sessionOptions);
  if (!session.userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const sp = new URL(request.url).searchParams;
  const isAdmin = session.role === "ADMIN";

  // Tab counts ignore the current tab (type / unassigned) but keep the stage chip
  const tabBase = buildLeadListWhere(session, sp, ["leadType", "unassigned"]);
  // Stage counts ignore the current stage but keep the tab
  const stageBase = buildLeadListWhere(session, sp, ["stage"]);

  const [byType, unassigned, byStatus, dueToday, overdue, stale] = await Promise.all([
    prisma.lead.groupBy({ by: ["leadType"], where: tabBase, _count: { _all: true } }),
    isAdmin
      ? prisma.lead.count({ where: { AND: [tabBase, UNASSIGNED_WHERE] } })
      : Promise.resolve(0),
    prisma.lead.groupBy({ by: ["status"], where: stageBase, _count: { _all: true } }),
    prisma.lead.count({ where: { AND: [stageBase, stageWhere("due_today")] } }),
    prisma.lead.count({ where: { AND: [stageBase, stageWhere("overdue")] } }),
    prisma.lead.count({ where: { AND: [stageBase, stageWhere("stale")] } }),
  ]);

  const types: Record<string, number> = { ALL: 0, UNASSIGNED: unassigned };
  for (const t of LEAD_TYPES) {
    types[t] = byType.find((r) => r.leadType === t)?._count._all ?? 0;
    types.ALL += types[t];
  }

  const stages: Record<string, number> = { new: 0, stale, due_today: dueToday, overdue, in_process: 0, won: 0, lost: 0 };
  for (const r of byStatus) {
    const s = r.status as string;
    const key = s === "NEW" ? "new" : WON.has(s) ? "won" : LOST.has(s) ? "lost" : "in_process";
    stages[key] += r._count._all;
  }
  // Keep key order stable for the client
  const ordered = Object.fromEntries(LEAD_STAGES.map((s) => [s.key, stages[s.key]]));

  return NextResponse.json({ types, stages: ordered });
}
