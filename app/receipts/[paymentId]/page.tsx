import { notFound, redirect } from "next/navigation";
import { format } from "date-fns";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/session";
import { canViewLead } from "@/lib/permissions";
import { LEAD_TYPE_LABELS } from "@/lib/utils";
import PrintButton from "./PrintButton";

const METHOD_LABELS: Record<string, string> = {
  CASH: "Cash", BANK_TRANSFER: "Bank Transfer", CARD: "Card", ONLINE: "Online", OTHER: "Other",
};

const npr = (n: number) => `NPR ${n.toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

export default async function ReceiptPage({ params }: { params: Promise<{ paymentId: string }> }) {
  const session = await getSession();
  if (!session.userId) redirect("/login");

  const { paymentId } = await params;
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    include: {
      recordedBy: { select: { name: true } },
      feeRecord: {
        include: {
          payments: { select: { id: true, amount: true, paidAt: true, createdAt: true } },
          lead: { select: { id: true, leadId: true, studentName: true, phone: true, leadType: true, assignedCounsellorId: true, createdById: true, teacherId: true } },
        },
      },
    },
  });
  if (!payment) notFound();
  const { lead } = payment.feeRecord;
  if (!canViewLead(session, lead)) notFound();

  // Balance as it stood right after this payment
  const net = payment.feeRecord.totalFee - payment.feeRecord.discount;
  const paidUpToThis = payment.feeRecord.payments
    .filter((p) => p.paidAt < payment.paidAt || (p.paidAt.getTime() === payment.paidAt.getTime() && p.createdAt <= payment.createdAt))
    .reduce((s, p) => s + p.amount, 0);
  const balanceAfter = Math.max(0, Math.round((net - paidUpToThis) * 100) / 100);

  return (
    <div className="min-h-screen bg-gray-100 print:bg-white py-8 print:py-0">
      <div className="max-w-xl mx-auto mb-4 flex justify-end gap-2 print:hidden">
        <PrintButton />
      </div>

      <div className="max-w-xl mx-auto bg-white shadow-sm print:shadow-none border border-gray-200 print:border-0 rounded-xl p-8">
        <div className="flex items-start justify-between border-b border-gray-200 pb-5">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-nobg.png" alt="" className="h-12 w-auto" />
            <div>
              <p className="font-bold text-gray-900 leading-tight">Global Gate Educational Consultancy Pvt. Ltd.</p>
              <p className="text-xs text-gray-500">Jadibuti Branch</p>
            </div>
          </div>
          <div className="text-right">
            <p className="text-xs uppercase tracking-wider text-gray-400">Receipt</p>
            <p className="text-lg font-bold text-gray-900">#{String(payment.receiptNo).padStart(5, "0")}</p>
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-y-3 gap-x-6 py-5 text-sm">
          <div><dt className="text-xs text-gray-400">Received from</dt><dd className="font-semibold text-gray-900">{lead.studentName}</dd></div>
          <div><dt className="text-xs text-gray-400">Student ID</dt><dd className="font-mono text-gray-900">{lead.leadId}</dd></div>
          <div><dt className="text-xs text-gray-400">Phone</dt><dd className="text-gray-900">{lead.phone}</dd></div>
          <div><dt className="text-xs text-gray-400">Programme</dt><dd className="text-gray-900">{LEAD_TYPE_LABELS[lead.leadType] ?? lead.leadType}</dd></div>
          <div><dt className="text-xs text-gray-400">Date</dt><dd className="text-gray-900">{format(payment.paidAt, "dd MMM yyyy")}</dd></div>
          <div><dt className="text-xs text-gray-400">Method</dt><dd className="text-gray-900">{METHOD_LABELS[payment.method] ?? payment.method}{payment.reference ? ` · ${payment.reference}` : ""}</dd></div>
        </dl>

        <div className="rounded-lg bg-gray-50 print:bg-white print:border print:border-gray-200 p-4 flex items-center justify-between">
          <span className="text-sm text-gray-600">Amount received</span>
          <span className="text-2xl font-bold text-gray-900">{npr(payment.amount)}</span>
        </div>

        <div className="grid grid-cols-3 gap-3 text-center text-xs mt-4">
          <div><p className="text-gray-400">Net course fee</p><p className="font-semibold text-gray-800 mt-0.5">{npr(net)}</p></div>
          <div><p className="text-gray-400">Paid to date</p><p className="font-semibold text-gray-800 mt-0.5">{npr(paidUpToThis)}</p></div>
          <div><p className="text-gray-400">Balance</p><p className="font-semibold text-gray-800 mt-0.5">{npr(balanceAfter)}</p></div>
        </div>

        {payment.notes && <p className="text-xs text-gray-500 mt-4">Note: {payment.notes}</p>}

        <div className="flex items-end justify-between mt-12 text-xs text-gray-500">
          <p>Received by: {payment.recordedBy.name}</p>
          <div className="text-center">
            <div className="w-40 border-t border-gray-300 mb-1" />
            Authorised signature
          </div>
        </div>
      </div>
    </div>
  );
}
