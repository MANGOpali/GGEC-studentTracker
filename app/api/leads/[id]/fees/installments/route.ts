import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { SessionData, sessionOptions } from "@/lib/session";
import { prisma } from "@/lib/db";
import { loadFeeRecord, loadLeadForFees } from "@/lib/feeAccess";

async function getSession(req: NextRequest) {
  return getIronSession<SessionData>(req, NextResponse.next(), sessionOptions);
}

type Item = { amount: number; dueDate: string; notes?: string };

/**
 * POST { items: [{ amount, dueDate, notes? }], replace?: boolean }
 * Adds instalments; replace=true swaps the whole plan (used by the monthly-plan generator).
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession(request);
  if (!session.userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const access = await loadLeadForFees(session, id);
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });

  const feeRecord = await prisma.feeRecord.findUnique({ where: { leadId: access.lead.id }, select: { id: true } });
  if (!feeRecord) return NextResponse.json({ error: "Set the total fee first" }, { status: 400 });

  const { items, replace } = (await request.json()) as { items: Item[]; replace?: boolean };
  if (!Array.isArray(items) || items.length === 0 || items.length > 24) {
    return NextResponse.json({ error: "Between 1 and 24 instalments required" }, { status: 400 });
  }
  for (const it of items) {
    if (!(Number(it.amount) > 0) || isNaN(new Date(it.dueDate).getTime())) {
      return NextResponse.json({ error: "Each instalment needs an amount and a due date" }, { status: 400 });
    }
  }

  await prisma.$transaction([
    ...(replace ? [prisma.feeInstallment.deleteMany({ where: { feeRecordId: feeRecord.id } })] : []),
    prisma.feeInstallment.createMany({
      data: items.map((it) => ({
        feeRecordId: feeRecord.id,
        amount: Number(it.amount),
        dueDate: new Date(it.dueDate),
        notes: it.notes || null,
      })),
    }),
    prisma.leadActivity.create({
      data: {
        leadId: access.lead.id,
        userId: session.userId,
        action: "FEE_UPDATED",
        metadata: { installments: items.length, replaced: !!replace },
      },
    }),
  ]);

  const updated = await loadFeeRecord(access.lead.id);
  return NextResponse.json({ feeRecord: updated }, { status: 201 });
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession(request);
  if (!session.userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const access = await loadLeadForFees(session, id);
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });

  const installmentId = new URL(request.url).searchParams.get("installmentId");
  if (!installmentId) return NextResponse.json({ error: "installmentId required" }, { status: 400 });

  const result = await prisma.feeInstallment.deleteMany({
    where: { id: installmentId, feeRecord: { leadId: access.lead.id } },
  });
  if (result.count === 0) return NextResponse.json({ error: "Instalment not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
