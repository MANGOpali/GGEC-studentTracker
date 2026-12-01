import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { FOLLOWUP_EXCLUDED_STATUSES } from "@/lib/leadStages";
import { holdInactiveStudents } from "@/services/studentStatusService";
import { nepalDayBounds } from "@/lib/nepalTime";

export async function GET(request: NextRequest) {
  // Vercel Cron sends "Authorization: Bearer <CRON_SECRET>"
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const now = new Date();
    const { todayStart, todayEnd } = nepalDayBounds(now); // office day in Nepal time

  // Find all non-archived leads with follow-up due today or overdue
  const leads = await prisma.lead.findMany({
    where: {
      isArchived: false,
      nextFollowUpAt: { lte: todayEnd },
      status: { notIn: [...FOLLOWUP_EXCLUDED_STATUSES] },
    },
    select: {
      id: true,
      leadId: true,
      studentName: true,
      nextFollowUpAt: true,
      assignedCounsellorId: true,
      createdById: true,
    },
  });

  // Students who stopped attending move to Hold (see studentStatusService for the safety rule)
  const held = await holdInactiveStudents().catch((e) => {
    console.error("Auto-hold failed:", e);
    return [];
  });

  if (leads.length === 0) return NextResponse.json({ notified: 0, heldStudents: held.length });

  // Avoid duplicate notifications: skip leads already notified today
  const existingToday = await prisma.notification.findMany({
    where: {
      title: { in: ["Follow-up Due", "Follow-up Overdue"] },
      createdAt: { gte: todayStart, lte: todayEnd },
      leadId: { in: leads.map((l) => l.id) },
    },
    select: { leadId: true, userId: true },
  });
  const alreadyNotified = new Set(existingToday.map((n) => `${n.leadId}:${n.userId}`));

  const [admins, receptionists] = await Promise.all([
    prisma.user.findMany({ where: { role: "ADMIN", isActive: true }, select: { id: true } }),
    prisma.user.findMany({ where: { role: "RECEPTIONIST", isActive: true }, select: { id: true } }),
  ]);
  const receptionistIds = new Set(receptionists.map((r) => r.id));

  const rows: { userId: string; title: string; message: string; leadId: string }[] = [];

  for (const lead of leads) {
    const isOverdue = lead.nextFollowUpAt! < todayStart;
    const title = isOverdue ? "Follow-up Overdue" : "Follow-up Due";
    const message = `Follow-up due for ${lead.studentName} (${lead.leadId})${isOverdue ? " — overdue" : " today"}.`;

    // Notify assigned counsellor
    if (lead.assignedCounsellorId) {
      const key = `${lead.id}:${lead.assignedCounsellorId}`;
      if (!alreadyNotified.has(key)) {
        rows.push({ userId: lead.assignedCounsellorId, title, message, leadId: lead.id });
      }
    }

    // Notify the receptionist who created the lead (for their own leads only)
    if (lead.createdById && receptionistIds.has(lead.createdById)) {
      const key = `${lead.id}:${lead.createdById}`;
      if (!alreadyNotified.has(key)) {
        rows.push({ userId: lead.createdById, title, message, leadId: lead.id });
      }
    }

    // Notify all admins
    for (const admin of admins) {
      const key = `${lead.id}:${admin.id}`;
      if (!alreadyNotified.has(key)) {
        rows.push({ userId: admin.id, title, message, leadId: lead.id });
      }
    }
  }

  if (rows.length > 0) {
    await prisma.notification.createMany({ data: rows });
  }

  return NextResponse.json({ notified: rows.length, leads: leads.length, heldStudents: held.length });
}
