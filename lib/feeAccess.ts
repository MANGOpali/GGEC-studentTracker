import { prisma } from "@/lib/db";
import { canEditLead } from "@/lib/permissions";
import type { SessionData } from "@/lib/session";

export const FEE_ROLES = ["ADMIN", "COUNSELLOR", "RECEPTIONIST"] as const;

/**
 * Fee record with payments + instalments: three flat queries in parallel, one round trip.
 * A nested Prisma include fetched each level one after another (~5 round trips to the
 * remote database). Names of who recorded what are not loaded — the fee screen doesn't show them.
 */
export async function loadFeeRecord(leadId: string) {
  const [record, payments, installments] = await Promise.all([
    prisma.feeRecord.findUnique({
      where: { leadId },
      select: { id: true, leadId: true, totalFee: true, discount: true, notes: true, createdAt: true, updatedAt: true },
    }),
    prisma.payment.findMany({
      where: { feeRecord: { leadId } },
      orderBy: { paidAt: "desc" },
      select: {
        id: true, amount: true, method: true, reference: true, paidAt: true, notes: true, receiptNo: true, createdAt: true,
      },
    }),
    prisma.feeInstallment.findMany({
      where: { feeRecord: { leadId } },
      orderBy: { dueDate: "asc" },
      select: { id: true, amount: true, dueDate: true, notes: true },
    }),
  ]);
  return record ? { ...record, payments, installments } : null;
}

/** Loads a lead the session may manage fees for, or returns an HTTP error to send back. */
export async function loadLeadForFees(session: SessionData, idOrLeadId: string) {
  if (!(FEE_ROLES as readonly string[]).includes(session.role)) return { error: "Forbidden", status: 403 } as const;
  const lead = await prisma.lead.findFirst({ where: { OR: [{ id: idOrLeadId }, { leadId: idOrLeadId }] } });
  if (!lead) return { error: "Not found", status: 404 } as const;
  if (!canEditLead(session, lead)) return { error: "Forbidden", status: 403 } as const;
  return { lead } as const;
}
