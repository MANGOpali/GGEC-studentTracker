import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { SessionData, sessionOptions } from "@/lib/session";
import { prisma } from "@/lib/db";
import { canEditLead, canViewLead } from "@/lib/permissions";
import { APPLICATION_STATUS_LABEL } from "@/lib/applications";
import { applicationSchema, applicationInclude } from "@/lib/applicationSchema";

async function loadLead(request: NextRequest, id: string) {
  const session = await getIronSession<SessionData>(request, NextResponse.next(), sessionOptions);
  if (!session.userId) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const lead = await prisma.lead.findFirst({ where: { OR: [{ id }, { leadId: id }] } });
  if (!lead) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  return { session, lead };
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadLead(request, (await params).id);
  if ("error" in r) return r.error;
  if (!canViewLead(r.session, r.lead)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const applications = await prisma.leadApplication.findMany({
    where: { leadId: r.lead.id },
    include: applicationInclude,
    orderBy: { createdAt: "asc" },
  });
  return NextResponse.json({ applications });
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadLead(request, (await params).id);
  if ("error" in r) return r.error;
  if (!canEditLead(r.session, r.lead)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const parsed = applicationSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Invalid input", details: parsed.error.flatten() }, { status: 400 });
  const d = parsed.data;

  const application = await prisma.leadApplication.create({
    data: {
      leadId: r.lead.id,
      universityId: d.universityId || null,
      universityName: d.universityName,
      course: d.course || null,
      intake: d.intake || null,
      status: d.status ?? "PREPARING",
      appliedAt: d.appliedAt ? new Date(d.appliedAt) : null,
      decisionAt: d.decisionAt ? new Date(d.decisionAt) : null,
      notes: d.notes || null,
      createdById: r.session.userId,
    },
    include: applicationInclude,
  });

  await prisma.leadActivity.create({
    data: {
      leadId: r.lead.id,
      userId: r.session.userId,
      action: "APPLICATION_UPDATED",
      metadata: { applicationId: application.id, summary: `Added ${application.universityName} — ${APPLICATION_STATUS_LABEL[application.status]}` },
    },
  });

  return NextResponse.json({ application }, { status: 201 });
}
