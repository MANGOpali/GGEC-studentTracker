"use client";

import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { DollarSign, TrendingDown, Users, AlertCircle, Calendar, ChevronDown, ChevronRight } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

interface FeeRecord {
  id: string;
  leadId: string;
  studentName: string;
  leadType: string;
  studentStatus: string | null;
  totalFee: number;
  discount: number;
  netFee: number;
  paid: number;
  paidInRange: number;
  balance: number;
  paymentStatus: "PAID" | "PARTIAL" | "UNPAID" | "NO_FEE";
}

interface Summary {
  totalStudents: number;
  studentsWithFee: number;
  totalRevenue: number;
  totalOutstanding: number;
  studentsWithDues: number;
  finishedOutstanding: number;
  finishedWithDues: number;
  hasRange: boolean;
}

interface Payer {
  leadId: string;
  studentName: string;
  amount: number;
  paidAt: string;
  paymentStatus: "PAID" | "PARTIAL" | "UNPAID";
  netFee: number;
  paidTotal: number;
}

interface MonthlyRow {
  month: string;
  revenue: number;
  paymentsCount: number;
  payers: Payer[];
}

const PAYMENT_STATUS_BADGE: Record<string, string> = {
  PAID:    "bg-green-100 text-green-700",
  PARTIAL: "bg-amber-100 text-amber-700",
  UNPAID:  "bg-red-100 text-red-600",
  NO_FEE:  "bg-gray-100 text-gray-500",
};

const CLASS_TYPE_LABELS: Record<string, string> = {
  IELTS_CLASS: "IELTS",
  PTE_CLASS: "PTE",
  DATE_BOOKING: "Date booking",
  STUDY_ABROAD: "Study abroad",
};

const STUDENT_STATUS_LABELS: Record<string, string> = {
  TRIAL: "Trial", ACTIVE: "Active", HOLD: "Hold", COMPLETE: "Complete", DROPPED: "Dropped",
};

function fmt(n: number) {
  return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function toIso(d: Date) {
  return d.toISOString().slice(0, 10);
}

function monthLabel(key: string) {
  const [y, m] = key.split("-").map(Number);
  const date = new Date(y, m - 1, 1);
  return date.toLocaleString(undefined, { month: "short", year: "numeric" });
}

function SummaryCard({ icon: Icon, label, value, sub, color }: {
  icon: React.ElementType; label: string; value: string; sub?: string; color: string;
}) {
  return (
    <div className="bg-white rounded-[22px] p-5 flex items-center gap-4">
      <div className={`w-11 h-11 rounded-2xl flex items-center justify-center flex-shrink-0 ${color}`}>
        <Icon size={20} />
      </div>
      <div className="min-w-0">
        <p className="text-2xl font-bold text-gray-900 leading-tight">{value}</p>
        <p className="text-sm text-gray-500 mt-0.5">{label}</p>
        {sub && <p className="text-xs text-gray-400 mt-0.5">{sub}</p>}
      </div>
    </div>
  );
}

export default function FeesReportSection() {
  const [classType, setClassType] = useState("ALL");
  const [studentStatus, setStudentStatus] = useState("ALL");
  const [paymentStatus, setPaymentStatus] = useState("ALL");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [expandedMonths, setExpandedMonths] = useState<Set<string>>(new Set());

  const toggleMonth = (m: string) => {
    setExpandedMonths((prev) => {
      const next = new Set(prev);
      if (next.has(m)) next.delete(m); else next.add(m);
      return next;
    });
  };

  const presets = useMemo(() => {
    const now = new Date();
    const thisMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const thisMonthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const lastMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0);
    const yearStart = new Date(now.getFullYear(), 0, 1);
    const yearEnd = new Date(now.getFullYear(), 11, 31);
    return {
      thisMonth: { from: toIso(thisMonthStart), to: toIso(thisMonthEnd) },
      lastMonth: { from: toIso(lastMonthStart), to: toIso(lastMonthEnd) },
      thisYear: { from: toIso(yearStart), to: toIso(yearEnd) },
    };
  }, []);

  const params = new URLSearchParams();
  if (classType !== "ALL") params.set("leadType", classType);
  if (studentStatus !== "ALL") params.set("studentStatus", studentStatus);
  if (paymentStatus !== "ALL") params.set("paymentStatus", paymentStatus);
  if (from) params.set("from", from);
  if (to) params.set("to", to);

  const { data, isLoading } = useQuery({
    queryKey: ["reports-fees", classType, studentStatus, paymentStatus, from, to],
    queryFn: () => fetch(`/api/reports/fees?${params}`).then((r) => r.json()),
    staleTime: 60_000,
  });

  const summary: Summary = data?.summary ?? { totalStudents: 0, studentsWithFee: 0, totalRevenue: 0, totalOutstanding: 0, studentsWithDues: 0, finishedOutstanding: 0, finishedWithDues: 0, hasRange: false };
  const records: FeeRecord[] = data?.records ?? [];
  const monthly: MonthlyRow[] = data?.monthly ?? [];

  const monthlyMax = monthly.reduce((m, r) => Math.max(m, r.revenue), 0);
  const revenueLabel = summary.hasRange ? "Revenue (in range)" : "Total Revenue";
  const revenueSub = summary.hasRange ? `${from || "start"} → ${to || "today"}` : "sum of all payments";

  return (
    <div className="space-y-6">
      {isLoading ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-2xl" />)}
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <SummaryCard icon={Users}        label="Total Students"   value={String(summary.totalStudents)}   color="bg-indigo-100 text-indigo-600" />
          <SummaryCard icon={DollarSign}   label="Students with Fee" value={String(summary.studentsWithFee)} color="bg-indigo-100 text-indigo-600" />
          <SummaryCard icon={TrendingDown} label={revenueLabel}     value={fmt(summary.totalRevenue)}      sub={revenueSub} color="bg-green-100 text-green-600" />
          <SummaryCard
            icon={AlertCircle}
            label="Outstanding"
            value={fmt(summary.totalOutstanding)}
            sub={`${summary.studentsWithDues} current student${summary.studentsWithDues === 1 ? "" : "s"} (same as Fees page)${
              summary.finishedWithDues > 0
                ? ` · + ${fmt(summary.finishedOutstanding)} owed by ${summary.finishedWithDues} completed/dropped`
                : ""}`}
            color="bg-red-100 text-red-600"
          />
        </div>
      )}

      {/* Filters */}
      <div className="bg-white rounded-xl border p-4 space-y-3">
        <div className="flex flex-wrap gap-3 items-end">
          <div className="space-y-1.5 min-w-[140px]">
            <p className="text-xs font-medium text-gray-500">Class Type</p>
            <Select value={classType} onValueChange={setClassType}>
              <SelectTrigger className="h-8 text-sm"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Classes</SelectItem>
                <SelectItem value="IELTS_CLASS">IELTS</SelectItem>
                <SelectItem value="PTE_CLASS">PTE</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 min-w-[140px]">
            <p className="text-xs font-medium text-gray-500">Student Status</p>
            <Select value={studentStatus} onValueChange={setStudentStatus}>
              <SelectTrigger className="h-8 text-sm"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Statuses</SelectItem>
                <SelectItem value="TRIAL">Trial</SelectItem>
                <SelectItem value="ACTIVE">Active</SelectItem>
                <SelectItem value="HOLD">Hold</SelectItem>
                <SelectItem value="COMPLETE">Complete</SelectItem>
                <SelectItem value="DROPPED">Dropped</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 min-w-[140px]">
            <p className="text-xs font-medium text-gray-500">Payment Status</p>
            <Select value={paymentStatus} onValueChange={setPaymentStatus}>
              <SelectTrigger className="h-8 text-sm"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All</SelectItem>
                <SelectItem value="PAID">Paid</SelectItem>
                <SelectItem value="PARTIAL">Partial</SelectItem>
                <SelectItem value="UNPAID">Unpaid</SelectItem>
                <SelectItem value="NO_FEE">No Fee Set</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-gray-500">From</p>
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="h-8 text-sm" />
          </div>
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-gray-500">To</p>
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="h-8 text-sm" />
          </div>
        </div>
        <div className="flex flex-wrap gap-2 pt-1">
          <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => { setFrom(presets.thisMonth.from); setTo(presets.thisMonth.to); }}>This Month</Button>
          <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => { setFrom(presets.lastMonth.from); setTo(presets.lastMonth.to); }}>Last Month</Button>
          <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => { setFrom(presets.thisYear.from); setTo(presets.thisYear.to); }}>This Year</Button>
          <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => { setFrom(""); setTo(""); }}>All Time</Button>
        </div>
      </div>

      {/* Monthly Revenue */}
      <div className="bg-white rounded-[22px] overflow-hidden">
        <div className="px-5 py-3 border-b border-[#F0F1F6] flex items-center gap-2">
          <Calendar size={16} className="text-gray-400" />
          <h3 className="font-semibold text-gray-900 text-sm">Monthly Revenue</h3>
          <span className="text-xs text-gray-400">{summary.hasRange ? "within selected range" : "all time"}</span>
        </div>
        {isLoading ? (
          <div className="p-6 space-y-3">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-8 rounded-lg" />)}</div>
        ) : monthly.length === 0 ? (
          <div className="text-center py-10 text-gray-400 text-sm">No payments in the selected range</div>
        ) : (
          <div className="divide-y divide-[#F0F1F6]">
            {monthly.map((m) => {
              const open = expandedMonths.has(m.month);
              return (
                <div key={m.month}>
                  <button
                    type="button"
                    onClick={() => toggleMonth(m.month)}
                    className="w-full px-5 py-3 flex items-center gap-4 hover:bg-gray-50/60 transition-colors text-left"
                  >
                    <div className="w-5 text-gray-400">
                      {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                    </div>
                    <div className="w-28 text-sm font-medium text-gray-700">{monthLabel(m.month)}</div>
                    <div className="flex-1 h-2 bg-gray-100 rounded-full overflow-hidden">
                      <div className="h-full bg-green-500 rounded-full" style={{ width: `${monthlyMax > 0 ? (m.revenue / monthlyMax) * 100 : 0}%` }} />
                    </div>
                    <div className="w-28 text-right text-sm font-semibold text-gray-900">{fmt(m.revenue)}</div>
                    <div className="w-24 text-right text-xs text-gray-500">{m.paymentsCount} payment{m.paymentsCount === 1 ? "" : "s"}</div>
                  </button>
                  {open && (
                    <div className="bg-gray-50/60 px-5 pb-3">
                      {m.payers.length === 0 ? (
                        <p className="py-2 text-xs text-gray-400">No payments</p>
                      ) : (
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="text-xs text-gray-400">
                              <th className="text-left py-2 font-semibold">Student</th>
                              <th className="text-left py-2 font-semibold">Date</th>
                              <th className="text-right py-2 font-semibold">Amount</th>
                              <th className="text-right py-2 font-semibold">Progress</th>
                              <th className="text-left py-2 font-semibold pl-4">Status</th>
                            </tr>
                          </thead>
                          <tbody>
                            {m.payers.map((p, i) => (
                              <tr key={`${p.leadId}-${i}`} className="border-t border-[#F0F1F6]">
                                <td className="py-1.5">
                                  <Link href={`/leads/${p.leadId}`} className="text-gray-800 hover:text-indigo-600 font-medium">
                                    {p.studentName}
                                  </Link>
                                </td>
                                <td className="py-1.5 text-gray-500 text-xs">{new Date(p.paidAt).toLocaleDateString()}</td>
                                <td className="py-1.5 text-right text-green-600 font-medium">{fmt(p.amount)}</td>
                                <td className="py-1.5 text-right text-gray-500 text-xs">{fmt(p.paidTotal)} / {fmt(p.netFee)}</td>
                                <td className="py-1.5 pl-4">
                                  <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${PAYMENT_STATUS_BADGE[p.paymentStatus]}`}>
                                    {p.paymentStatus}
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Students table */}
      <div className="bg-white rounded-[22px] overflow-hidden">
        {isLoading ? (
          <div className="p-6 space-y-3">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-10 rounded-lg" />)}</div>
        ) : records.length === 0 ? (
          <div className="text-center py-16 text-gray-400 text-sm">No records match the selected filters</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#F0F1F6] bg-gray-50">
                  {["Student", "Lead ID", "Class", "Status", "Total Fee", "Discount", "Net Fee", "Paid", summary.hasRange ? "Paid in Range" : null, "Balance", "Payment"].filter(Boolean).map((h) => (
                    <th key={h as string} className={`px-4 py-3 text-xs font-semibold text-gray-400 ${["Student", "Lead ID", "Class", "Status", "Payment"].includes(h as string) ? "text-left" : "text-right"}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F1F6]">
                {records.map((r) => (
                  <tr key={r.id} className="hover:bg-gray-50/60 transition-colors">
                    <td className="px-4 py-3">
                      <Link href={`/leads/${r.id}`} className="font-semibold text-gray-900 hover:text-indigo-600 transition-colors">
                        {r.studentName}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-gray-500 text-xs">{r.leadId}</td>
                    <td className="px-4 py-3 text-gray-600">{CLASS_TYPE_LABELS[r.leadType] ?? r.leadType}</td>
                    <td className="px-4 py-3 text-gray-600">{r.studentStatus ? (STUDENT_STATUS_LABELS[r.studentStatus] ?? r.studentStatus) : "—"}</td>
                    <td className="px-4 py-3 text-right text-gray-700">{r.totalFee > 0 ? fmt(r.totalFee) : "—"}</td>
                    <td className="px-4 py-3 text-right text-gray-500">{r.discount > 0 ? fmt(r.discount) : "—"}</td>
                    <td className="px-4 py-3 text-right text-gray-700">{r.netFee > 0 ? fmt(r.netFee) : "—"}</td>
                    <td className="px-4 py-3 text-right text-green-600 font-medium">{r.paid > 0 ? fmt(r.paid) : "—"}</td>
                    {summary.hasRange && (
                      <td className="px-4 py-3 text-right text-emerald-600 font-medium">{r.paidInRange > 0 ? fmt(r.paidInRange) : "—"}</td>
                    )}
                    <td className={`px-4 py-3 text-right font-semibold ${r.balance > 0 ? "text-red-600" : r.netFee > 0 ? "text-green-600" : "text-gray-400"}`}>
                      {r.netFee > 0 ? fmt(r.balance) : "—"}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${PAYMENT_STATUS_BADGE[r.paymentStatus]}`}>
                        {r.paymentStatus.replace("_", " ")}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
