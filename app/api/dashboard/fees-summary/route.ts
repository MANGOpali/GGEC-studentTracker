import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { endOfDay, addDays } from "date-fns";
import { SessionData, sessionOptions } from "@/lib/session";
import { prisma } from "@/lib/db";
import { allocateInstallments, FINISHED_STUDENT_STATUSES } from "@/lib/fees";
import { nepalDayRange } from "@/lib/nepalTime";

type FeeRow = {
  leadDbId: string; leadId: string; studentName: string; phone: string;
  net: number; paid: number;
  installments: { id: string; amount: number; dueDate: string }[] | null;
};

// Front-desk fee snapshot: today's collections, instalments due/overdue, and who still owes money.
// Two SQL queries in parallel (one round trip) — payments and instalments are aggregated in SQL.
export async function GET(request: NextRequest) {
  const session = await getIronSession<SessionData>(request, NextResponse.next(), sessionOptions);
  if (!session.userId || (session.role !== "ADMIN" && session.role !== "RECEPTIONIST")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const now = new Date();
  const weekEnd = endOfDay(addDays(now, 7));
  const { start: dayStart, end: dayEnd } = nepalDayRange(null); // office day in Nepal time

  const [[today], rows] = await Promise.all([
    prisma.$queryRaw<{ collected: number; n: number }[]>`
      SELECT COALESCE(SUM(amount), 0)::float AS collected, count(*)::int AS n
      FROM "Payment" WHERE "paidAt" >= ${dayStart} AND "paidAt" < ${dayEnd}`,
    prisma.$queryRaw<FeeRow[]>`
      SELECT l.id AS "leadDbId", l."leadId", l."studentName", l.phone,
             (f."totalFee" - f.discount)::float AS net,
             COALESCE((SELECT SUM(p.amount) FROM "Payment" p WHERE p."feeRecordId" = f.id), 0)::float AS paid,
             (SELECT json_agg(json_build_object('id', i.id, 'amount', i.amount, 'dueDate', i."dueDate") ORDER BY i."dueDate")
                FROM "FeeInstallment" i WHERE i."feeRecordId" = f.id) AS installments
      FROM "FeeRecord" f
      JOIN "Lead" l ON l.id = f."leadId"
      WHERE l."isArchived" = false
        AND (l."studentStatus" IS NULL OR l."studentStatus"::text <> ALL(${[...FINISHED_STUDENT_STATUSES]}))`,
  ]);

  const dues: { id: string; leadId: string; studentName: string; phone: string; balance: number }[] = [];
  const dueInstallments: {
    leadDbId: string; studentName: string; phone: string; dueDate: Date; remaining: number; overdue: boolean;
  }[] = [];

  for (const r of rows) {
    const balance = Math.round((r.net - r.paid) * 100) / 100;
    if (balance > 0) dues.push({ id: r.leadDbId, leadId: r.leadId, studentName: r.studentName, phone: r.phone, balance });

    for (const a of allocateInstallments(r.installments ?? [], r.paid, now)) {
      const due = new Date(a.installment.dueDate);
      if (a.remaining <= 0 || due > weekEnd) continue;
      dueInstallments.push({
        leadDbId: r.leadDbId, studentName: r.studentName, phone: r.phone,
        dueDate: due, remaining: a.remaining, overdue: a.state === "OVERDUE",
      });
    }
  }

  dues.sort((a, b) => b.balance - a.balance);
  dueInstallments.sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime());

  return NextResponse.json({
    collectedToday: today.collected,
    paymentsToday: today.n,
    studentsWithDues: dues.length,
    totalOutstanding: dues.reduce((s, d) => s + d.balance, 0),
    topDues: dues.slice(0, 5),
    installmentsOverdue: dueInstallments.filter((d) => d.overdue).length,
    installmentsDueThisWeek: dueInstallments.filter((d) => !d.overdue).length,
    dueInstallments: dueInstallments.slice(0, 8),
  });
}
