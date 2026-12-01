import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { SessionData, sessionOptions } from "@/lib/session";
import { prisma } from "@/lib/db";
import { loadFeeRecord, loadLeadForFees } from "@/lib/feeAccess";

async function getSession(req: NextRequest) {
  return getIronSession<SessionData>(req, NextResponse.next(), sessionOptions);
}

const METHODS = ["CASH", "BANK_TRANSFER", "CARD", "ONLINE", "OTHER"];

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession(request);
  if (!session.userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // Previously any logged-in user could record a payment on any lead
  const { id } = await params;
  const access = await loadLeadForFees(session, id);
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const { lead } = access;

  const feeRecord = await prisma.feeRecord.findUnique({ where: { leadId: lead.id }, select: { id: true } });
  if (!feeRecord) return NextResponse.json({ error: "No fee record exists" }, { status: 400 });

  const { amount, method, reference, paidAt, notes } = await request.json();
  if (!amount || Number(amount) <= 0) return NextResponse.json({ error: "Invalid amount" }, { status: 400 });
  if (method && !METHODS.includes(method)) return NextResponse.json({ error: "Invalid method" }, { status: 400 });

  const payment = await prisma.payment.create({
    data: {
      feeRecordId: feeRecord.id,
      amount: Number(amount),
      method: method ?? "CASH",
      reference: reference ?? null,
      paidAt: paidAt ? new Date(paidAt) : new Date(),
      notes: notes ?? null,
      recordedById: session.userId,
    },
  });

  await prisma.leadActivity.create({
    data: {
      leadId: lead.id,
      userId: session.userId,
      action: "PAYMENT_RECORDED",
      metadata: { paymentId: payment.id, amount: payment.amount, method: payment.method, receiptNo: payment.receiptNo },
    },
  });

  const updatedFeeRecord = await loadFeeRecord(lead.id);
  return NextResponse.json({ payment, feeRecord: updatedFeeRecord }, { status: 201 });
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession(request);
  if (!session.userId || session.role !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { id } = await params;
  const paymentId = new URL(request.url).searchParams.get("paymentId");
  if (!paymentId) return NextResponse.json({ error: "paymentId required" }, { status: 400 });

  // Only delete a payment that belongs to this lead
  const payment = await prisma.payment.findFirst({
    where: { id: paymentId, feeRecord: { lead: { OR: [{ id }, { leadId: id }] } } },
    include: { feeRecord: { select: { leadId: true } } },
  });
  if (!payment) return NextResponse.json({ error: "Payment not found" }, { status: 404 });

  await prisma.$transaction([
    prisma.payment.delete({ where: { id: payment.id } }),
    prisma.leadActivity.create({
      data: {
        leadId: payment.feeRecord.leadId,
        userId: session.userId,
        action: "PAYMENT_DELETED",
        metadata: {
          paymentId: payment.id, amount: payment.amount, method: payment.method,
          receiptNo: payment.receiptNo, paidAt: payment.paidAt.toISOString(),
        },
      },
    }),
  ]);
  return NextResponse.json({ ok: true });
}
