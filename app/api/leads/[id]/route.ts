import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { SessionData, sessionOptions } from "@/lib/session";
import { prisma } from "@/lib/db";
import { updateLeadSchema } from "@/lib/validations";
import { canEditLead } from "@/lib/permissions";
import { createNotification, notifyAdmins } from "@/services/notificationService";
import { normalizePhone } from "@/lib/utils";

const MILESTONE_STATUSES = new Set(["ENROLLED", "VISA_GRANTED", "APPLICATION_SUBMITTED", "OFFER_RECEIVED", "COMPLETED", "CONFIRMED"]);

async function getSession(req: NextRequest) {
  const res = NextResponse.next();
  return getIronSession<SessionData>(req, res, sessionOptions);
}

type Ref = { id: string; name: string } | null;
type Related = {
  country: Ref; source: Ref; intake: Ref; branch: Ref;
  assignedCounsellor: { id: string; name: string; email: string } | null;
  teacher: Ref;
  shift: { id: string; name: string; startTime: string; endTime: string; days: string[] } | null;
  createdBy: Ref;
  openTasks: number; documents: number; credentials: number; applications: number;
  docTypes: string[] | null;
  feeBalance: number | null;
};
type ActivityRow = {
  id: string; action: string; metadata: Record<string, unknown> | null; createdAt: Date;
  userId: string; userName: string | null; userRole: string | null;
};

/**
 * Lead detail = 2 queries in parallel (one round trip): related names + tab counts,
 * and the activity timeline with user names joined in. The database is remote, so
 * this replaces ~10 queries over 2 rounds plus 5 extra requests from the page.
 */
async function buildLeadResponse(rawLead: Awaited<ReturnType<typeof prisma.lead.findFirst>>) {
  if (!rawLead) return null;

  const [[rel], activities] = await Promise.all([
    prisma.$queryRaw<Related[]>`
      SELECT
        CASE WHEN c.id IS NULL THEN NULL ELSE json_build_object('id', c.id, 'name', c.name) END AS country,
        CASE WHEN s.id IS NULL THEN NULL ELSE json_build_object('id', s.id, 'name', s.name) END AS source,
        CASE WHEN i.id IS NULL THEN NULL ELSE json_build_object('id', i.id, 'name', i.name) END AS intake,
        CASE WHEN b.id IS NULL THEN NULL ELSE json_build_object('id', b.id, 'name', b.name) END AS branch,
        CASE WHEN co.id IS NULL THEN NULL ELSE json_build_object('id', co.id, 'name', co.name, 'email', co.email) END AS "assignedCounsellor",
        CASE WHEN te.id IS NULL THEN NULL ELSE json_build_object('id', te.id, 'name', te.name) END AS teacher,
        CASE WHEN sh.id IS NULL THEN NULL ELSE json_build_object('id', sh.id, 'name', sh.name, 'startTime', sh."startTime", 'endTime', sh."endTime", 'days', sh.days) END AS shift,
        CASE WHEN cb.id IS NULL THEN NULL ELSE json_build_object('id', cb.id, 'name', cb.name) END AS "createdBy",
        (SELECT count(*)::int FROM "LeadTask" t WHERE t."leadId" = l.id AND t.status <> 'DONE') AS "openTasks",
        (SELECT count(*)::int FROM "LeadDocument" d WHERE d."leadId" = l.id) AS documents,
        (SELECT count(*)::int FROM "StudentCredential" sc WHERE sc."leadId" = l.id) AS credentials,
        (SELECT count(*)::int FROM "LeadApplication" a WHERE a."leadId" = l.id) AS applications,
        (SELECT array_agg(DISTINCT d."docType") FROM "LeadDocument" d WHERE d."leadId" = l.id) AS "docTypes",
        (SELECT (f."totalFee" - f.discount - COALESCE((SELECT SUM(p.amount) FROM "Payment" p WHERE p."feeRecordId" = f.id), 0))::float
           FROM "FeeRecord" f WHERE f."leadId" = l.id) AS "feeBalance"
      FROM "Lead" l
      LEFT JOIN "Country" c ON c.id = l."countryId"
      LEFT JOIN "LeadSource" s ON s.id = l."sourceId"
      LEFT JOIN "Intake" i ON i.id = l."intakeId"
      LEFT JOIN "Branch" b ON b.id = l."branchId"
      LEFT JOIN "User" co ON co.id = l."assignedCounsellorId"
      LEFT JOIN "User" te ON te.id = l."teacherId"
      LEFT JOIN "Shift" sh ON sh.id = l."shiftId"
      LEFT JOIN "User" cb ON cb.id = l."createdById"
      WHERE l.id = ${rawLead.id}`,
    prisma.$queryRaw<ActivityRow[]>`
      SELECT a.id, a.action::text AS action, a.metadata, a."createdAt", a."userId",
             u.name AS "userName", u.role::text AS "userRole"
      FROM "LeadActivity" a
      LEFT JOIN "User" u ON u.id = a."userId"
      WHERE a."leadId" = ${rawLead.id}
      ORDER BY a."createdAt" DESC
      LIMIT 50`,
  ]);

  return {
    ...rawLead,
    country: rawLead.countryId ? (rel.country ?? { id: rawLead.countryId, name: "—" }) : null,
    source: rel.source ?? { id: rawLead.sourceId, name: "—" },
    intake: rel.intake,
    branch: rel.branch,
    assignedCounsellor: rel.assignedCounsellor,
    teacher: rel.teacher,
    shift: rel.shift,
    createdBy: rel.createdBy ?? { id: rawLead.createdById, name: "—" },
    // Tab badges + WhatsApp template data, so the page needs no extra requests
    summary: {
      openTasks: rel.openTasks,
      documents: rel.documents,
      credentials: rel.credentials,
      applications: rel.applications,
      docTypes: rel.docTypes ?? [],
      feeBalance: rel.feeBalance,
    },
    activities: activities.map((a) => ({
      id: a.id,
      action: a.action,
      metadata: a.metadata,
      createdAt: a.createdAt,
      userId: a.userId,
      user: { id: a.userId, name: a.userName ?? "—", role: a.userRole ?? "COUNSELLOR" },
    })),
  };
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession(request);
  if (!session.userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const rawLead = await prisma.lead.findFirst({ where: { OR: [{ id }, { leadId: id }] } });

  if (!rawLead) return NextResponse.json({ error: "Lead not found" }, { status: 404 });

  if (!canEditLead(session, rawLead)) {
    const task = await prisma.leadTask.findFirst({ where: { leadId: rawLead.id, assignedToId: session.userId } });
    if (!task) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const lead = await buildLeadResponse(rawLead);
  return NextResponse.json({ lead });
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession(request);
  if (!session.userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const existing = await prisma.lead.findFirst({ where: { OR: [{ id }, { leadId: id }] } });
  if (!existing) return NextResponse.json({ error: "Lead not found" }, { status: 404 });
  if (!canEditLead(session, existing)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  try {
    const body = await request.json();
    const parsed = updateLeadSchema.safeParse(body);
    if (!parsed.success) {
      console.error("Lead update validation failed:", parsed.error.flatten());
      return NextResponse.json({ error: "Validation failed", details: parsed.error.flatten() }, { status: 400 });
    }

    const { status: newStatus, nextFollowUpAt, followUpNotes, lastContactedAt, ...rest } = parsed.data;

    const { bookingDate, leadType, ...restFields } = rest;
    const updateData: Record<string, unknown> = { ...restFields };
    if (leadType) updateData.leadType = leadType;
    if (newStatus) updateData.status = newStatus;
    if (nextFollowUpAt) updateData.nextFollowUpAt = new Date(nextFollowUpAt);
    if (nextFollowUpAt === "") updateData.nextFollowUpAt = null; // "" = clear the follow-up
    if (followUpNotes !== undefined) updateData.followUpNotes = followUpNotes;
    if (lastContactedAt) updateData.lastContactedAt = new Date(lastContactedAt);
    if (bookingDate) updateData.bookingDate = new Date(bookingDate);
    if (bookingDate === "") updateData.bookingDate = null;
    if (restFields.email === "") updateData.email = null;
    if (restFields.countryId === "") updateData.countryId = null;
    if (restFields.intakeId === "") updateData.intakeId = null;
    if (restFields.branchId === "") updateData.branchId = null;
    if (restFields.assignedCounsellorId === "") updateData.assignedCounsellorId = null;
    if (restFields.teacherId === "") updateData.teacherId = null;
    if (restFields.teacherId && restFields.teacherId !== existing.teacherId) updateData.teacherId = restFields.teacherId;
    if (restFields.shiftId === "") updateData.shiftId = null;
    if (restFields.classType === "") updateData.classType = null;
    if (restFields.studentStatus === "") updateData.studentStatus = null;
    if (restFields.phone) updateData.phoneNormalized = normalizePhone(restFields.phone);

    const updated = await prisma.lead.update({ where: { id: existing.id }, data: updateData });

    // Log activity
    const statusChanged = !!newStatus && newStatus !== existing.status;
    const activityType = statusChanged ? "CHANGE_STATUS" : "UPDATE_LEAD";
    await prisma.leadActivity.create({
      data: {
        leadId: updated.id,
        userId: session.userId,
        action: activityType,
        metadata: newStatus ? { from: existing.status, to: newStatus } : { fields: Object.keys(rest) },
      },
    });

    // Notifications for status changes (fire-and-forget)
    if (statusChanged && newStatus) {
      const leadLabel = `${existing.leadId} (${existing.studentName})`;
      const notifyPromises: Promise<unknown>[] = [];

      // Notify admins on milestone statuses, or when a counsellor changes any status
      if (MILESTONE_STATUSES.has(newStatus)) {
        notifyPromises.push(
          notifyAdmins(
            `Lead ${newStatus.replace(/_/g, " ")}`,
            `${leadLabel} is now ${newStatus.replace(/_/g, " ").toLowerCase()}.`,
            existing.id,
            session.userId,
          )
        );
      } else if (session.role !== "ADMIN") {
        notifyPromises.push(
          notifyAdmins(
            "Lead Status Updated",
            `${session.name || "A user"} changed ${leadLabel} to ${newStatus.replace(/_/g, " ")}.`,
            existing.id,
            session.userId,
          )
        );
      }

      // Notify assigned counsellor when someone else changes status on their lead
      if (existing.assignedCounsellorId && existing.assignedCounsellorId !== session.userId) {
        notifyPromises.push(
          createNotification({
            userId: existing.assignedCounsellorId,
            title: "Lead Status Changed",
            message: `Status of ${leadLabel} was changed to ${newStatus.replace(/_/g, " ")}.`,
            leadId: existing.id,
          })
        );
      }

      // Notify receptionist creator when status changes on a lead they created
      if (existing.createdById && existing.createdById !== session.userId) {
        const creator = await prisma.user.findUnique({ where: { id: existing.createdById }, select: { role: true } });
        if (creator?.role === "RECEPTIONIST") {
          notifyPromises.push(
            createNotification({
              userId: existing.createdById,
              title: "Lead Status Updated",
              message: `Status of ${leadLabel} was changed to ${newStatus.replace(/_/g, " ")}.`,
              leadId: existing.id,
            })
          );
        }
      }

      Promise.all(notifyPromises).catch(() => {});
    }

    // Notify teacher when assigned to a lead
    const newTeacherId = updateData.teacherId as string | null | undefined;
    if (newTeacherId && newTeacherId !== existing.teacherId) {
      createNotification({
        userId: newTeacherId,
        title: "Student Assigned",
        message: `${existing.studentName} (${existing.leadId}) has been assigned to you.`,
        leadId: existing.id,
      }).catch(() => {});
    }

    const lead = await buildLeadResponse(updated);
    return NextResponse.json({ lead });
  } catch (err) {
    console.error("Update lead error:", err);
    return NextResponse.json({ error: "Failed to update lead" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession(request);
  if (!session.userId || session.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;
  const existing = await prisma.lead.findFirst({ where: { OR: [{ id }, { leadId: id }] } });
  if (!existing) return NextResponse.json({ error: "Lead not found" }, { status: 404 });

  // Soft delete (archive)
  await prisma.lead.update({ where: { id: existing.id }, data: { isArchived: true } });
  await prisma.leadActivity.create({
    data: { leadId: existing.id, userId: session.userId, action: "ARCHIVE_LEAD" },
  });

  return NextResponse.json({ success: true });
}
