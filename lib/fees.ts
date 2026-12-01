// Fee instalment helpers — pure functions, safe for client and server.

/**
 * Which students the fee screens count (Fees page, dashboard fee card, Reports):
 * every non-archived student with a fee record. "Outstanding" everywhere is what CURRENT
 * students owe: Complete / Dropped students are finished, so their unpaid balance is shown
 * separately (Reports only) instead of inside the front desk's to-collect figure.
 */
export const FINISHED_STUDENT_STATUSES = ["COMPLETE", "DROPPED"] as const;
export function isFinishedStudent(studentStatus: string | null | undefined): boolean {
  return studentStatus === "COMPLETE" || studentStatus === "DROPPED";
}

export type InstallmentState = "PAID" | "PARTIAL" | "DUE" | "OVERDUE" | "UPCOMING";

export interface InstallmentLike { id: string; amount: number; dueDate: string | Date }

export interface AllocatedInstallment<T extends InstallmentLike = InstallmentLike> {
  installment: T;
  paid: number;
  remaining: number;
  state: InstallmentState;
}

const DUE_SOON_DAYS = 7;

/**
 * Payments are not tied to a specific instalment: the total paid is applied to
 * instalments oldest-due-first. This matches how a front desk thinks about it
 * ("they've paid the first two and half of the third").
 */
export function allocateInstallments<T extends InstallmentLike>(
  installments: T[],
  totalPaid: number,
  now = new Date(),
): AllocatedInstallment<T>[] {
  const today = new Date(now); today.setHours(0, 0, 0, 0);
  const soon = new Date(today); soon.setDate(soon.getDate() + DUE_SOON_DAYS);
  let pool = totalPaid;

  return [...installments]
    .sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime())
    .map((inst) => {
      const paid = Math.min(inst.amount, Math.max(0, pool));
      pool -= paid;
      const remaining = Math.round((inst.amount - paid) * 100) / 100;
      const due = new Date(inst.dueDate); due.setHours(0, 0, 0, 0);
      let state: InstallmentState;
      if (remaining <= 0) state = "PAID";
      else if (due < today) state = "OVERDUE";
      else if (due <= soon) state = paid > 0 ? "PARTIAL" : "DUE";
      else state = paid > 0 ? "PARTIAL" : "UPCOMING";
      return { installment: inst, paid, remaining, state };
    });
}

/** Splits `total` into `count` monthly instalments starting on `firstDue` (last one absorbs rounding). */
export function buildMonthlyPlan(total: number, count: number, firstDue: Date): { amount: number; dueDate: Date }[] {
  const n = Math.max(1, Math.floor(count));
  const base = Math.floor(total / n);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(firstDue);
    d.setMonth(d.getMonth() + i);
    return { amount: i === n - 1 ? Math.round((total - base * (n - 1)) * 100) / 100 : base, dueDate: d };
  });
}
