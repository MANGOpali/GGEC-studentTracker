import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { SessionData, sessionOptions } from "@/lib/session";
import { prisma } from "@/lib/db";
import { canEditLead } from "@/lib/permissions";
import { APPLICATION_STATUS_LABEL } from "@/lib/applications";
import { applicationSchema, applicationInclude } from "@/lib/applicationSchema";

async function load(request: NextRequest, id: string, appId: string) {
  const session = await getIronSession<SessionData>(request, NextResponse.next(), sessionOptions);
  if (!session.userId) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const lead = await prisma.lead.findFirst({ where: { OR: [{ id }, { leadId: id }] } });
  if (!lead) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  if (!canEditLead(session, lead)) return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  const app = await prisma.leadApplication.findFirst({ where: { id: appId, leadId: lead.id } });
  if (!app) return { error: NextResponse.json({ error: "Application not found" }, { status: 404 }) };
  return { session, lead, app };
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string; appId: string }> }) {
  const { id, appId } = await params;
  const r = await load(request, id, appId);
  if ("error" in r) return r.error;

  const parsed = applicationSchema.partial().safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Invalid input", details: parsed.error.flatten() }, { status: 400 });
  const d = parsed.data;

  const data: Record<string, unknown> = {};
  if (d.universityName !== undefined) data.universityName = d.universityName;
  if (d.universityId !== undefined) data.universityId = d.universityId || null;
  if (d.course !== undefined) data.course = d.course || null;
  if (d.intake !== undefined) data.intake = d.intake || null;
  if (d.status !== undefined) data.status = d.status;
  if (d.appliedAt !== undefined) data.appliedAt = d.appliedAt ? new Date(d.appliedAt) : null;
  if (d.decisionAt !== undefined) data.decisionAt = d.decisionAt ? new Date(d.decisionAt) : null;
  if (d.notes !== undefined) data.notes = d.notes || null;
  // Moving to "Applied" without a date stamps today
  if (d.status === "APPLIED" && !r.app.appliedAt && d.appliedAt === undefined) data.appliedAt = new Date();

  const application = await prisma.leadApplication.update({ where: { id: r.app.id }, data, include: applicationInclude });

  const statusChanged = d.status && d.status !== r.app.status;
  await prisma.leadActivity.create({
    data: {
      leadId: r.lead.id,
      userId: r.session.userId,
      action: "APPLICATION_UPDATED",
      metadata: {
        applicationId: application.id,
        summary: statusChanged
          ? `${application.universityName}: ${APPLICATION_STATUS_LABEL[r.app.status]} → ${APPLICATION_STATUS_LABEL[application.status]}`
          : `Edited ${application.universityName}`,
      },
    },
  });

  return NextResponse.json({ application });
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string; appId: string }> }) {
  const { id, appId } = await params;
  const r = await load(request, id, appId);
  if ("error" in r) return r.error;

  await prisma.$transaction([
    prisma.leadApplication.delete({ where: { id: r.app.id } }),
    prisma.leadActivity.create({
      data: {
        leadId: r.lead.id,
        userId: r.session.userId,
        action: "APPLICATION_UPDATED",
        metadata: { applicationId: r.app.id, summary: `Removed ${r.app.universityName}` },
      },
    }),
  ]);
  return NextResponse.json({ ok: true });
}
