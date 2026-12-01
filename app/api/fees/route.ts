import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { SessionData, sessionOptions } from "@/lib/session";
import { prisma } from "@/lib/db";
import { allocateInstallments, FINISHED_STUDENT_STATUSES } from "@/lib/fees";
import { nepalDayRange } from "@/lib/nepalTime";

type PaymentRow = {
  id: string; receiptNo: number; amount: number; method: string; reference: string | null; paidAt: Date;
  leadDbId: string; leadId: string; studentName: string; recordedBy: string | null;
};
type FeeRow = {
  leadDbId: string; leadId: string; studentName: string; phone: string; leadType: string; studentStatus: string | null;
  net: number; paid: number; lastPaidAt: Date | null;
  installments: { id: string; amount: number; dueDate: string }[] | null;
};

/**
 * Front-desk Fees page: one day's collections (cash closing) and everyone who still owes.
 * Two SQL queries in parallel — one round trip to the remote database.
 * ?date=YYYY-MM-DD picks the day (Nepal time, default today).
 */
export async function GET(request: NextRequest) {
  const session = await getIronSession<SessionData>(request, NextResponse.next(), sessionOptions);
  if (!session.userId || (session.role !== "ADMIN" && session.role !== "RECEPTIONIST")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { date, start, end } = nepalDayRange(new URL(request.url).searchParams.get("date"));

  const [payments, rows] = await Promise.all([
    prisma.$queryRaw<PaymentRow[]>`
      SELECT p.id, p."receiptNo", p.amount::float AS amount, p.method::text AS method, p.reference, p."paidAt",
             l.id AS "leadDbId", l."leadId", l."studentName", u.name AS "recordedBy"
      FROM "Payment" p
      JOIN "FeeRecord" f ON f.id = p."feeRecordId"
      JOIN "Lead" l ON l.id = f."leadId"
      LEFT JOIN "User" u ON u.id = p."recordedById"
      WHERE p."paidAt" >= ${start} AND p."paidAt" < ${end}
      ORDER BY p."paidAt" DESC`,
    prisma.$queryRaw<FeeRow[]>`
      SELECT l.id AS "leadDbId", l."leadId", l."studentName", l.phone, l."leadType"::text AS "leadType",
             l."studentStatus"::text AS "studentStatus",
             (f."totalFee" - f.discount)::float AS net,
             COALESCE(p.paid, 0)::float AS paid, p."lastPaidAt",
             (SELECT json_agg(json_build_object('id', i.id, 'amount', i.amount, 'dueDate', i."dueDate") ORDER BY i."dueDate")
                FROM "FeeInstallment" i WHERE i."feeRecordId" = f.id) AS installments
      FROM "FeeRecord" f
      JOIN "Lead" l ON l.id = f."leadId"
      LEFT JOIN LATERAL (
        SELECT SUM(amount) AS paid, max("paidAt") AS "lastPaidAt" FROM "Payment" WHERE "feeRecordId" = f.id
      ) p ON true
      WHERE l."isArchived" = false
        AND (l."studentStatus" IS NULL OR l."studentStatus"::text <> ALL(${[...FINISHED_STUDENT_STATUSES]}))`,
  ]);

  // Day summary by payment method
  const byMethod: Record<string, { total: number; n: number }> = {};
  for (const p of payments) {
    byMethod[p.method] ??= { total: 0, n: 0 };
    byMethod[p.method].total += p.amount;
    byMethod[p.method].n += 1;
  }

  // Everyone with a balance, with their next unpaid instalment
  const now = new Date();
  const dues = [];
  for (const r of rows) {
    const balance = Math.round((r.net - r.paid) * 100) / 100;
    if (balance <= 0) continue;
    const alloc = allocateInstallments(r.installments ?? [], r.paid, now);
    const unpaid = alloc.filter((a) => a.remaining > 0);
    const overdue = unpaid.filter((a) => a.state === "OVERDUE");
    const next = unpaid[0];
    dues.push({
      id: r.leadDbId, leadId: r.leadId, studentName: r.studentName, phone: r.phone,
      leadType: r.leadType, studentStatus: r.studentStatus,
      net: r.net, paid: r.paid, balance, lastPaidAt: r.lastPaidAt,
      overdueAmount: Math.round(overdue.reduce((s, a) => s + a.remaining, 0) * 100) / 100,
      overdueCount: overdue.length,
      next: next ? { dueDate: next.installment.dueDate, remaining: next.remaining, state: next.state } : null,
    });
  }
  // Overdue first (largest overdue amount), then soonest next instalment, then biggest balance
  dues.sort((a, b) =>
    b.overdueAmount - a.overdueAmount ||
    (a.next ? new Date(a.next.dueDate).getTime() : Infinity) - (b.next ? new Date(b.next.dueDate).getTime() : Infinity) ||
    b.balance - a.balance);

  return NextResponse.json({
    day: {
      date,
      total: payments.reduce((s, p) => s + p.amount, 0),
      count: payments.length,
      byMethod: Object.entries(byMethod).map(([method, v]) => ({ method, ...v })).sort((a, b) => b.total - a.total),
      payments,
    },
    dues,
    totals: {
      outstanding: Math.round(dues.reduce((s, d) => s + d.balance, 0) * 100) / 100,
      studentsWithDues: dues.length,
      overdueStudents: dues.filter((d) => d.overdueAmount > 0).length,
      overdueAmount: Math.round(dues.reduce((s, d) => s + d.overdueAmount, 0) * 100) / 100,
    },
  });
}
