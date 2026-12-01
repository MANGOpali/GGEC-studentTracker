import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { SessionData, sessionOptions } from "@/lib/session";
import { prisma } from "@/lib/db";
import { isFinishedStudent } from "@/lib/fees";

async function getSession(req: NextRequest) {
  const res = NextResponse.next();
  return getIronSession<SessionData>(req, res, sessionOptions);
}

function parseDate(s: string | null, endOfDay = false): Date | null {
  if (!s) return null;
  const d = new Date(s);
  if (isNaN(d.getTime())) return null;
  if (endOfDay) d.setHours(23, 59, 59, 999);
  else d.setHours(0, 0, 0, 0);
  return d;
}

function monthKey(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export async function GET(request: NextRequest) {
  const session = await getSession(request);
  if (!session.userId || session.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const leadTypeParam = searchParams.get("leadType");
  const studentStatusParam = searchParams.get("studentStatus");
  const paymentStatusParam = searchParams.get("paymentStatus");
  const fromDate = parseDate(searchParams.get("from"), false);
  const toDate = parseDate(searchParams.get("to"), true);
  const hasRange = Boolean(fromDate || toDate);

  // Same students as the Fees page (everyone with a fee record), plus class students who
  // have no fee set yet so admin can spot them. Archived leads are left out everywhere.
  const leads = await prisma.lead.findMany({
    where: {
      isArchived: false,
      OR: [
        { feeRecord: { isNot: null } },
        { leadType: { in: ["IELTS_CLASS", "PTE_CLASS"] }, teacherId: { not: null } },
      ],
      ...(leadTypeParam ? { leadType: leadTypeParam as never } : {}),
      ...(studentStatusParam ? { studentStatus: studentStatusParam as never } : {}),
    },
    select: {
      id: true,
      leadId: true,
      studentName: true,
      leadType: true,
      studentStatus: true,
      feeRecord: {
        select: {
          totalFee: true,
          discount: true,
          payments: { select: { amount: true, paidAt: true } },
        },
      },
    },
    orderBy: { studentName: "asc" },
  });

  let totalRevenueInRange = 0;
  // Outstanding = current students (matches the Fees page); finished students' dues kept apart
  let totalOutstanding = 0;
  let studentsWithDues = 0;
  let finishedOutstanding = 0;
  let finishedWithDues = 0;
  let studentsWithFee = 0;
  const monthlyMap = new Map<string, {
    revenue: number;
    count: number;
    payers: Array<{
      leadId: string;
      studentName: string;
      amount: number;
      paidAt: string;
      paymentStatus: "PAID" | "PARTIAL" | "UNPAID";
      netFee: number;
      paidTotal: number;
    }>;
  }>();

  const records = leads.map((lead) => {
    const fr = lead.feeRecord;
    if (!fr) {
      return {
        id: lead.id,
        leadId: lead.leadId,
        studentName: lead.studentName,
        leadType: lead.leadType,
        studentStatus: lead.studentStatus,
        totalFee: 0,
        discount: 0,
        netFee: 0,
        paid: 0,
        paidInRange: 0,
        balance: 0,
        paymentStatus: "NO_FEE" as const,
      };
    }
    studentsWithFee++;
    const paidTotal = fr.payments.reduce((sum, p) => sum + p.amount, 0);
    const netFee = fr.totalFee - fr.discount;
    const balance = Math.max(0, Math.round((netFee - paidTotal) * 100) / 100);

    let paymentStatus: "PAID" | "PARTIAL" | "UNPAID";
    if (balance === 0 && netFee > 0) paymentStatus = "PAID";
    else if (paidTotal > 0) paymentStatus = "PARTIAL";
    else paymentStatus = "UNPAID";

    let paidInRange = 0;
    for (const p of fr.payments) {
      const d = new Date(p.paidAt);
      if (fromDate && d < fromDate) continue;
      if (toDate && d > toDate) continue;
      paidInRange += p.amount;
      const key = monthKey(d);
      const entry = monthlyMap.get(key) ?? { revenue: 0, count: 0, payers: [] };
      entry.revenue += p.amount;
      entry.count += 1;
      entry.payers.push({
        leadId: lead.id,
        studentName: lead.studentName,
        amount: p.amount,
        paidAt: d.toISOString(),
        paymentStatus,
        netFee,
        paidTotal,
      });
      monthlyMap.set(key, entry);
    }

    totalRevenueInRange += paidInRange;
    if (balance > 0) {
      if (isFinishedStudent(lead.studentStatus)) { finishedOutstanding += balance; finishedWithDues++; }
      else { totalOutstanding += balance; studentsWithDues++; }
    }

    return {
      id: lead.id,
      leadId: lead.leadId,
      studentName: lead.studentName,
      leadType: lead.leadType,
      studentStatus: lead.studentStatus,
      totalFee: fr.totalFee,
      discount: fr.discount,
      netFee,
      paid: paidTotal,
      paidInRange,
      balance,
      paymentStatus,
    };
  });

  const filtered = paymentStatusParam
    ? records.filter((r) => r.paymentStatus === paymentStatusParam)
    : records;

  filtered.sort((a, b) => b.balance - a.balance);

  const monthly = Array.from(monthlyMap.entries())
    .map(([month, v]) => ({
      month,
      revenue: v.revenue,
      paymentsCount: v.count,
      payers: v.payers.sort((a, b) => b.amount - a.amount),
    }))
    .sort((a, b) => a.month.localeCompare(b.month));

  return NextResponse.json({
    summary: {
      totalStudents: leads.length,
      studentsWithFee,
      totalRevenue: totalRevenueInRange,
      totalOutstanding,
      studentsWithDues,
      finishedOutstanding,
      finishedWithDues,
      hasRange,
    },
    records: filtered,
    monthly,
  });
}
