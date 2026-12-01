import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { SessionData, sessionOptions } from "@/lib/session";
import { prisma } from "@/lib/db";
import { canViewLead } from "@/lib/permissions";
import { loadFeeRecord, loadLeadForFees } from "@/lib/feeAccess";

async function getSession(req: NextRequest) {
  return getIronSession<SessionData>(req, NextResponse.next(), sessionOptions);
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession(request);
  if (!session.userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const lead = await prisma.lead.findFirst({ where: { OR: [{ id }, { leadId: id }] } });
  if (!lead) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!canViewLead(session, lead)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  return NextResponse.json({ feeRecord: await loadFeeRecord(lead.id) });
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession(request);
  if (!session.userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const access = await loadLeadForFees(session, id);
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const { lead } = access;

  const { totalFee, discount, notes } = await request.json();
  if (!totalFee || Number(totalFee) <= 0) return NextResponse.json({ error: "Invalid fee amount" }, { status: 400 });
  if (Number(discount ?? 0) < 0 || Number(discount ?? 0) > Number(totalFee)) {
    return NextResponse.json({ error: "Discount must be between 0 and the total fee" }, { status: 400 });
  }

  const before = await prisma.feeRecord.findUnique({ where: { leadId: lead.id }, select: { totalFee: true, discount: true } });
  const feeRecord = await prisma.feeRecord.upsert({
    where: { leadId: lead.id },
    update: { totalFee: Number(totalFee), discount: Number(discount ?? 0), notes: notes ?? null },
    create: { leadId: lead.id, totalFee: Number(totalFee), discount: Number(discount ?? 0), notes: notes ?? null, createdById: session.userId },
    select: { totalFee: true, discount: true },
  });

  // Audit trail for money changes
  await prisma.leadActivity.create({
    data: {
      leadId: lead.id,
      userId: session.userId,
      action: "FEE_UPDATED",
      metadata: { before: before ?? null, after: { totalFee: feeRecord.totalFee, discount: feeRecord.discount } },
    },
  });

  return NextResponse.json({ feeRecord: await loadFeeRecord(lead.id) });
}
