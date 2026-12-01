import { subDays } from "date-fns";
import { prisma } from "@/lib/db";
import { notifyAdmins, createNotification } from "@/services/notificationService";

export const HOLD_AFTER_DAYS = 7;

/**
 * Attendance marked present/late → student becomes ACTIVE if their status was
 * not set or HOLD. TRIAL is left alone: converting a trial is a human decision.
 */
export async function activateAttendingStudents(leadIds: string[], markedById: string): Promise<number> {
  if (leadIds.length === 0) return 0;
  const toActivate = await prisma.lead.findMany({
    where: { id: { in: leadIds }, isArchived: false, OR: [{ studentStatus: null }, { studentStatus: "HOLD" }] },
    select: { id: true, studentStatus: true },
  });
  if (toActivate.length === 0) return 0;

  await prisma.$transaction([
    prisma.lead.updateMany({ where: { id: { in: toActivate.map((l) => l.id) } }, data: { studentStatus: "ACTIVE" } }),
    prisma.leadActivity.createMany({
      data: toActivate.map((l) => ({
        leadId: l.id,
        userId: markedById,
        action: "UPDATE_LEAD" as const,
        metadata: { studentStatus: { from: l.studentStatus, to: "ACTIVE" }, auto: true, reason: "Attendance marked" },
      })),
    }),
  ]);
  return toActivate.length;
}

/**
 * Daily: ACTIVE students who have not attended for HOLD_AFTER_DAYS move to HOLD —
 * but only when their shift has actually been taking attendance in that window,
 * so a class that simply isn't marking attendance never puts anyone on hold.
 */
export async function holdInactiveStudents(): Promise<{ id: string; leadId: string; studentName: string; teacherId: string | null }[]> {
  const since = subDays(new Date(), HOLD_AFTER_DAYS);
  const held = await prisma.$queryRaw<{ id: string; leadId: string; studentName: string; teacherId: string | null }[]>`
    UPDATE "Lead" l
    SET "studentStatus" = 'HOLD', "updatedAt" = now()
    WHERE l."isArchived" = false
      AND l."studentStatus" = 'ACTIVE'
      AND l."shiftId" IS NOT NULL
      AND l."createdAt" < ${since}
      AND EXISTS (SELECT 1 FROM "Attendance" a WHERE a."shiftId" = l."shiftId" AND a.date >= ${since})
      AND NOT EXISTS (
        SELECT 1 FROM "Attendance" a
        WHERE a."leadId" = l.id AND a.date >= ${since} AND a.status IN ('PRESENT', 'LATE')
      )
    RETURNING l.id, l."leadId", l."studentName", l."teacherId"`;

  if (held.length > 0) {
    const names = held.slice(0, 5).map((h) => h.studentName).join(", ");
    notifyAdmins(
      "Students moved to Hold",
      `${held.length} student${held.length === 1 ? "" : "s"} missed ${HOLD_AFTER_DAYS}+ days of class: ${names}${held.length > 5 ? "…" : ""}`,
    ).catch(() => {});
    for (const h of held) {
      if (h.teacherId) {
        createNotification({
          userId: h.teacherId,
          title: "Student on Hold",
          message: `${h.studentName} (${h.leadId}) hasn't attended for ${HOLD_AFTER_DAYS}+ days and was moved to Hold.`,
          leadId: h.id,
        }).catch(() => {});
      }
    }
  }
  return held;
}
