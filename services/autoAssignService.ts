import { prisma } from "@/lib/db";
import { WON_STATUSES, LOST_STATUSES } from "@/lib/leadStages";
import { createNotification } from "@/services/notificationService";

const SETTING_KEY = "auto_assign";
const CLOSED = [...WON_STATUSES, ...LOST_STATUSES];

/** Auto-assign is on unless an admin has turned it off in Settings. */
export async function isAutoAssignEnabled(): Promise<boolean> {
  const setting = await prisma.integrationSetting.findUnique({ where: { key: SETTING_KEY } });
  return setting?.value !== "off";
}

export async function setAutoAssignEnabled(enabled: boolean): Promise<void> {
  await prisma.integrationSetting.upsert({
    where: { key: SETTING_KEY },
    update: { value: enabled ? "on" : "off" },
    create: { key: SETTING_KEY, value: enabled ? "on" : "off" },
  });
}

/** Open-lead count for every active counsellor (0 for counsellors with none). */
async function counsellorLoads(): Promise<Map<string, { name: string; open: number }>> {
  const [counsellors, loads] = await Promise.all([
    prisma.user.findMany({ where: { role: "COUNSELLOR", isActive: true }, select: { id: true, name: true }, orderBy: { createdAt: "asc" } }),
    prisma.lead.groupBy({
      by: ["assignedCounsellorId"],
      where: { isArchived: false, assignedCounsellorId: { not: null }, status: { notIn: CLOSED as never } },
      _count: { _all: true },
    }),
  ]);
  const map = new Map<string, { name: string; open: number }>();
  for (const c of counsellors) {
    map.set(c.id, { name: c.name, open: loads.find((l) => l.assignedCounsellorId === c.id)?._count._all ?? 0 });
  }
  return map;
}

function lightest(map: Map<string, { name: string; open: number }>): string | null {
  let best: string | null = null;
  for (const [id, v] of map) {
    if (best === null || v.open < map.get(best)!.open) best = id;
  }
  return best;
}

async function recordAssignment(leadId: string, leadLabel: string, counsellorId: string, counsellorName: string, byUserId: string) {
  await prisma.leadActivity.create({
    data: { leadId, userId: byUserId, action: "ASSIGN_LEAD", metadata: { counsellorId, counsellorName, auto: true } },
  });
  createNotification({
    userId: counsellorId,
    title: "New Lead Assigned",
    message: `${leadLabel} was auto-assigned to you.`,
    leadId,
  }).catch(() => {});
}

/**
 * Assigns a newly created study-abroad lead to the counsellor with the fewest open leads.
 * Returns the counsellor, or null when auto-assign is off or nobody is available.
 */
export async function autoAssignLead(
  lead: { id: string; leadId: string; studentName: string },
  byUserId: string,
): Promise<{ id: string; name: string } | null> {
  if (!(await isAutoAssignEnabled())) return null;
  const loads = await counsellorLoads();
  const id = lightest(loads);
  if (!id) return null;
  const name = loads.get(id)!.name;
  await prisma.lead.update({ where: { id: lead.id }, data: { assignedCounsellorId: id } });
  await recordAssignment(lead.id, `${lead.leadId} (${lead.studentName})`, id, name, byUserId);
  return { id, name };
}

/** Admin action: spread every open, unassigned study-abroad lead across counsellors. */
export async function assignAllUnassigned(byUserId: string): Promise<{ assigned: number; perCounsellor: Record<string, number> }> {
  const [leads, loads] = await Promise.all([
    prisma.lead.findMany({
      where: { isArchived: false, assignedCounsellorId: null, leadType: "STUDY_ABROAD", status: { notIn: CLOSED as never } },
      select: { id: true, leadId: true, studentName: true },
      orderBy: { createdAt: "asc" },
    }),
    counsellorLoads(),
  ]);
  const perCounsellor: Record<string, number> = {};
  if (loads.size === 0) return { assigned: 0, perCounsellor };

  for (const lead of leads) {
    const id = lightest(loads)!;
    const entry = loads.get(id)!;
    await prisma.lead.update({ where: { id: lead.id }, data: { assignedCounsellorId: id } });
    await recordAssignment(lead.id, `${lead.leadId} (${lead.studentName})`, id, entry.name, byUserId);
    entry.open += 1;
    perCounsellor[entry.name] = (perCounsellor[entry.name] ?? 0) + 1;
  }
  return { assigned: leads.length, perCounsellor };
}
