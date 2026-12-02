import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { Prisma } from "@prisma/client";
import { SessionData, sessionOptions } from "@/lib/session";
import { prisma } from "@/lib/db";
import { canEditLead, canViewLead } from "@/lib/permissions";

async function load(request: NextRequest, id: string) {
  const session = await getIronSession<SessionData>(request, NextResponse.next(), sessionOptions);
  if (!session.userId) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const lead = await prisma.lead.findFirst({
    where: { OR: [{ id }, { leadId: id }] },
    select: { id: true, leadId: true, studentName: true, phone: true, educationLevel: true, assignedCounsellorId: true, createdById: true, teacherId: true, intake: { select: { name: true } }, country: { select: { name: true } } },
  });
  if (!lead) return { error: NextResponse.json({ error: "Lead not found" }, { status: 404 }) };
  return { session, lead };
}

/** The lead's basics (to pre-fill) and its latest saved assessments */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await load(request, id);
  if ("error" in r) return r.error;
  if (!canViewLead(r.session, r.lead)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const assessments = await prisma.leadAssessment.findMany({
    where: { leadId: r.lead.id },
    orderBy: { createdAt: "desc" },
    take: 5,
    select: { id: true, intake: true, level: true, profile: true, summary: true, shortlist: true, createdAt: true, createdBy: { select: { name: true } } },
  });
  const { assignedCounsellorId: _a, createdById: _c, teacherId: _t, ...lead } = r.lead;
  return NextResponse.json({ lead, assessments });
}

/** Save an assessment (profile, summary counts, shortlist) on the lead */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await load(request, id);
  if ("error" in r) return r.error;
  if (!canEditLead(r.session, r.lead)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = await request.json().catch(() => null);
  const intake = typeof body?.intake === "string" ? body.intake.slice(0, 20) : "";
  const level = body?.level === "UG" || body?.level === "PG" ? body.level : null;
  if (!intake || !level) return NextResponse.json({ error: "Missing intake or level" }, { status: 400 });
  if (!body.profile || typeof body.profile !== "object") return NextResponse.json({ error: "Missing profile" }, { status: 400 });

  // Shortlist entries are short records chosen on screen; keep them bounded
  const shortlist = Array.isArray(body.shortlist)
    ? body.shortlist.slice(0, 30).map((s: Record<string, unknown>) => ({
        universityId: String(s.universityId ?? "").slice(0, 40),
        name: String(s.name ?? "").slice(0, 160),
        column: String(s.column ?? "").slice(0, 120),
        status: String(s.status ?? "").slice(0, 20),
        course: s.course ? String(s.course).slice(0, 300) : null,
        fee: typeof s.fee === "number" ? s.fee : null,
      }))
    : [];
  const summary = body.summary && typeof body.summary === "object" ? body.summary : {};
  if (JSON.stringify(body.profile).length > 4000) return NextResponse.json({ error: "Profile too large" }, { status: 400 });

  const [assessment] = await prisma.$transaction([
    prisma.leadAssessment.create({
      data: {
        leadId: r.lead.id, intake, level,
        profile: body.profile as Prisma.InputJsonValue,
        summary: summary as Prisma.InputJsonValue,
        shortlist: shortlist as Prisma.InputJsonValue,
        createdById: r.session.userId,
      },
      select: { id: true, createdAt: true },
    }),
    prisma.leadActivity.create({
      data: {
        leadId: r.lead.id,
        userId: r.session.userId,
        action: "ADD_NOTE",
        metadata: {
          note: `UK profile assessment (${level === "UG" ? "Bachelor's" : "Master's"}, ${intake.replace("_", " ")}): ${shortlist.length} on shortlist${shortlist.length ? `: ${shortlist.map((s: { name: string }) => s.name).join(", ")}` : ""}`,
        },
      },
    }),
  ]);
  return NextResponse.json({ assessment });
}
