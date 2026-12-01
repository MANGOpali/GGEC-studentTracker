"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  Wallet, AlertTriangle, Receipt, Printer, Search, X, Phone, MessageCircle, ChevronLeft, ChevronRight,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn, formatDate, LEAD_TYPE_LABELS } from "@/lib/utils";
import { MESSAGE_TEMPLATES, whatsappLink } from "@/lib/messageTemplates";
import { nepalToday } from "@/lib/nepalTime";

type Payment = {
  id: string; receiptNo: number; amount: number; method: string; reference: string | null; paidAt: string;
  leadDbId: string; leadId: string; studentName: string; recordedBy: string | null;
};
type Due = {
  id: string; leadId: string; studentName: string; phone: string; leadType: string; studentStatus: string | null;
  net: number; paid: number; balance: number; lastPaidAt: string | null;
  overdueAmount: number; overdueCount: number;
  next: { dueDate: string; remaining: number; state: string } | null;
};
type FeesData = {
  day: { date: string; total: number; count: number; byMethod: { method: string; total: number; n: number }[]; payments: Payment[] };
  dues: Due[];
  totals: { outstanding: number; studentsWithDues: number; overdueStudents: number; overdueAmount: number };
};

const METHOD_LABEL: Record<string, string> = {
  CASH: "Cash", BANK_TRANSFER: "Bank transfer", CARD: "Card", ONLINE: "Online", OTHER: "Other",
};
const npr = (n: number) => `NPR ${Math.round(n).toLocaleString()}`;
const time = (d: string) => new Date(d).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kathmandu" });

const DUE_TABS = [
  { key: "all",     label: "All dues" },
  { key: "overdue", label: "Overdue" },
  { key: "week",    label: "Due this week" },
  { key: "noplan",  label: "No instalment plan" },
] as const;
type DueTab = (typeof DUE_TABS)[number]["key"];

function shiftDate(d: string, days: number) {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + days);
  return t.toISOString().slice(0, 10);
}

/** Front-desk Fees page (admin + reception): day's collections for cash closing, and who still owes. */
export default function FeesClient() {
  const today = nepalToday();
  const [date, setDate] = useState(today);
  const [tab, setTab] = useState<DueTab>("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const PAGE = 25;

  const { data, isLoading } = useQuery<FeesData>({
    queryKey: ["fees-page", date],
    queryFn: () => fetch(`/api/fees?date=${date}`).then((r) => r.json()),
    staleTime: 30_000,
    placeholderData: (prev) => prev,
  });
  const { data: me } = useQuery({
    queryKey: ["me"],
    queryFn: () => fetch("/api/auth/me").then((r) => r.json()),
    staleTime: 5 * 60_000,
  });

  const day = data?.day;
  const totals = data?.totals;

  const weekEnd = Date.now() + 7 * 86_400_000;
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.dues ?? []).filter((d) => {
      if (tab === "overdue" && d.overdueAmount <= 0) return false;
      if (tab === "week" && !(d.next && d.next.state !== "OVERDUE" && new Date(d.next.dueDate).getTime() <= weekEnd)) return false;
      if (tab === "noplan" && d.next) return false;
      if (q && !(d.studentName.toLowerCase().includes(q) || d.phone.includes(q) || d.leadId.toLowerCase().includes(q))) return false;
      return true;
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, tab, search]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const shown = filtered.slice((page - 1) * PAGE, page * PAGE);

  function remind(d: Due) {
    const t = MESSAGE_TEMPLATES.find((m) => m.key === "fee_reminder")!;
    const text = t.build({
      studentName: d.studentName, staffName: me?.user?.name ?? "Global Gate", leadType: d.leadType,
      programme: LEAD_TYPE_LABELS[d.leadType] ?? "", balance: d.balance,
    });
    window.open(whatsappLink(d.phone, text), "_blank", "noopener,noreferrer");
    fetch(`/api/leads/${d.id}/message`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ template: "fee_reminder" }),
    }).catch(() => {});
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Fees</h1>
          <p className="text-sm text-gray-500 mt-0.5">Daily collections and outstanding dues</p>
        </div>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 print:hidden">
        {isLoading && !data ? (
          Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-2xl" />)
        ) : (
          <>
            <div className="bg-white rounded-2xl border border-gray-200 p-4">
              <p className="text-xs font-medium text-gray-500 flex items-center gap-1.5"><Receipt size={13} />Collected {date === today ? "today" : formatDate(date)}</p>
              <p className="text-2xl font-bold text-emerald-600 mt-1 tabular-nums">{npr(day?.total ?? 0)}</p>
              <p className="text-xs text-gray-400">{day?.count ?? 0} payment{day?.count === 1 ? "" : "s"}</p>
            </div>
            <div className="bg-white rounded-2xl border border-gray-200 p-4">
              <p className="text-xs font-medium text-gray-500 flex items-center gap-1.5"><Wallet size={13} />Outstanding</p>
              <p className="text-2xl font-bold text-gray-900 mt-1 tabular-nums">{npr(totals?.outstanding ?? 0)}</p>
              <p className="text-xs text-gray-400">{totals?.studentsWithDues ?? 0} students with dues</p>
            </div>
            <button
              onClick={() => { setTab("overdue"); setPage(1); }}
              className="text-left bg-white rounded-2xl border border-red-200 p-4 hover:bg-red-50/40 transition-colors"
            >
              <p className="text-xs font-medium text-red-600 flex items-center gap-1.5"><AlertTriangle size={13} />Overdue instalments</p>
              <p className="text-2xl font-bold text-red-600 mt-1 tabular-nums">{npr(totals?.overdueAmount ?? 0)}</p>
              <p className="text-xs text-gray-400">{totals?.overdueStudents ?? 0} students — tap to list</p>
            </button>
          </>
        )}
      </div>

      {/* Day closing */}
      <section className="bg-white rounded-2xl border border-gray-200 shadow-sm print:border-0 print:shadow-none">
        <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-b border-gray-100">
          <h2 className="font-semibold text-gray-900 mr-auto">
            Day closing <span className="hidden print:inline">— {formatDate(date)}</span>
          </h2>
          <div className="flex items-center gap-1 print:hidden">
            <Button variant="outline" size="sm" className="h-8 w-8 p-0" onClick={() => setDate(shiftDate(date, -1))} title="Previous day"><ChevronLeft size={14} /></Button>
            <input
              type="date"
              value={date}
              max={today}
              onChange={(e) => e.target.value && setDate(e.target.value)}
              className="h-8 border border-gray-200 rounded-lg px-2 text-sm"
            />
            <Button variant="outline" size="sm" className="h-8 w-8 p-0" disabled={date >= today} onClick={() => setDate(shiftDate(date, 1))} title="Next day"><ChevronRight size={14} /></Button>
            {date !== today && <Button variant="ghost" size="sm" className="h-8 text-xs" onClick={() => setDate(today)}>Today</Button>}
            <Button variant="outline" size="sm" className="h-8 gap-1 text-xs" onClick={() => window.print()} disabled={!day?.count}>
              <Printer size={13} />Print
            </Button>
          </div>
        </div>

        {/* By method */}
        <div className="flex flex-wrap gap-2 px-4 py-3 border-b border-gray-100">
          <span className="text-sm font-semibold text-gray-900 mr-2 tabular-nums">Total {npr(day?.total ?? 0)}</span>
          {(day?.byMethod ?? []).map((m) => (
            <span key={m.method} className="text-xs bg-gray-100 text-gray-700 px-2.5 py-1 rounded-full tabular-nums">
              {METHOD_LABEL[m.method] ?? m.method}: <span className="font-semibold">{npr(m.total)}</span> ({m.n})
            </span>
          ))}
        </div>

        {isLoading && !data ? (
          <div className="p-4 space-y-2">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-10" />)}</div>
        ) : !day?.payments.length ? (
          <p className="px-4 py-8 text-sm text-gray-400 text-center">No payments recorded {date === today ? "today" : "on this day"}.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wide text-gray-400 border-b border-gray-100">
                  <th className="px-4 py-2 font-medium">Receipt</th>
                  <th className="px-4 py-2 font-medium">Time</th>
                  <th className="px-4 py-2 font-medium">Student</th>
                  <th className="px-4 py-2 font-medium">Method</th>
                  <th className="px-4 py-2 font-medium text-right">Amount</th>
                  <th className="px-4 py-2 font-medium">Recorded by</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {day.payments.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-2">
                      <Link href={`/receipts/${p.id}`} target="_blank" className="font-mono text-xs text-blue-600 hover:underline">#{p.receiptNo}</Link>
                    </td>
                    <td className="px-4 py-2 text-gray-500 whitespace-nowrap">{time(p.paidAt)}</td>
                    <td className="px-4 py-2">
                      <Link href={`/leads/${p.leadDbId}#fees`} className="text-gray-900 hover:text-blue-700">{p.studentName}</Link>
                    </td>
                    <td className="px-4 py-2 text-gray-600 whitespace-nowrap">
                      {METHOD_LABEL[p.method] ?? p.method}{p.reference ? <span className="text-gray-400"> · {p.reference}</span> : null}
                    </td>
                    <td className="px-4 py-2 text-right font-semibold tabular-nums">{npr(p.amount)}</td>
                    <td className="px-4 py-2 text-gray-500">{p.recordedBy ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Dues */}
      <section className="bg-white rounded-2xl border border-gray-200 shadow-sm print:hidden">
        <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-b border-gray-100">
          <div className="flex gap-1 overflow-x-auto mr-auto">
            {DUE_TABS.map((t) => (
              <button
                key={t.key}
                onClick={() => { setTab(t.key); setPage(1); }}
                className={cn(
                  "px-3 py-1 rounded-full border text-xs font-medium whitespace-nowrap transition-colors",
                  tab === t.key ? "bg-gray-900 text-white border-gray-900" : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50",
                )}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="relative w-full sm:w-64">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <Input placeholder="Search name, phone or ID…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} className="pl-8 h-8 text-sm" />
            {search && <button onClick={() => setSearch("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400"><X size={13} /></button>}
          </div>
        </div>

        {isLoading && !data ? (
          <div className="p-4 space-y-2">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div>
        ) : shown.length === 0 ? (
          <p className="px-4 py-10 text-sm text-gray-400 text-center">No students match.</p>
        ) : (
          <ul className="divide-y divide-gray-100">
            {shown.map((d) => (
              <li key={d.id} className="flex flex-col sm:flex-row sm:items-center gap-2 px-4 py-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <Link href={`/leads/${d.id}#fees`} className="font-semibold text-sm text-gray-900 hover:text-blue-700">{d.studentName}</Link>
                    <span className="text-[10px] font-mono text-gray-400 bg-gray-100 px-1.5 py-0.5 rounded">{d.leadId}</span>
                    <span className="text-[10px] text-gray-500">{LEAD_TYPE_LABELS[d.leadType] ?? d.leadType}</span>
                  </div>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Paid {npr(d.paid)} of {npr(d.net)}
                    {d.lastPaidAt ? ` · last paid ${formatDate(d.lastPaidAt)}` : " · nothing paid yet"}
                  </p>
                </div>
                <div className="sm:w-56 text-xs">
                  {d.overdueAmount > 0 ? (
                    <span className="text-red-600 font-medium">⚠ {npr(d.overdueAmount)} overdue ({d.overdueCount})</span>
                  ) : d.next ? (
                    <span className={cn(d.next.state === "DUE" ? "text-amber-600 font-medium" : "text-gray-500")}>
                      Next: {npr(d.next.remaining)} on {formatDate(d.next.dueDate)}
                    </span>
                  ) : (
                    <span className="text-gray-400">No instalment plan</span>
                  )}
                </div>
                <div className="flex items-center gap-1 sm:justify-end">
                  <span className="text-sm font-bold text-red-600 tabular-nums w-28 text-right mr-1">{npr(d.balance)}</span>
                  <a href={`tel:${d.phone}`} title={`Call ${d.phone}`} className="p-1.5 rounded-lg text-green-600 hover:bg-green-50"><Phone size={14} /></a>
                  <button onClick={() => remind(d)} title="Send fee reminder on WhatsApp" className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50">
                    <MessageCircle size={14} />
                  </button>
                  <Link href={`/leads/${d.id}#fees`}>
                    <Button variant="outline" size="sm" className="h-7 text-xs">Collect</Button>
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}

        <div className="flex items-center justify-between px-4 py-3 border-t border-gray-100 bg-gray-50/50 rounded-b-2xl">
          <span className="text-xs text-gray-500">
            {filtered.length === 0 ? "0" : `${(page - 1) * PAGE + 1}–${Math.min(page * PAGE, filtered.length)}`} of {filtered.length}
          </span>
          <div className="flex items-center gap-1">
            <Button variant="outline" size="sm" className="h-7 w-7 p-0" disabled={page === 1} onClick={() => setPage(page - 1)}><ChevronLeft size={14} /></Button>
            <span className="text-xs text-gray-500 px-2">{page} / {pages}</span>
            <Button variant="outline" size="sm" className="h-7 w-7 p-0" disabled={page >= pages} onClick={() => setPage(page + 1)}><ChevronRight size={14} /></Button>
          </div>
        </div>
      </section>
    </div>
  );
}
