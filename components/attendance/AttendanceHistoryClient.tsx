"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, CalendarDays, ChevronLeft, ChevronRight, Clock, Download, AlertTriangle, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { nepalToday } from "@/lib/nepalTime";

type Mark = "PRESENT" | "ABSENT" | "LATE" | "EXCUSED";
const CELL: Record<Mark, { short: string; cls: string; label: string }> = {
  PRESENT: { short: "P", cls: "bg-emerald-500 text-white", label: "Present" },
  ABSENT:  { short: "A", cls: "bg-red-500 text-white",     label: "Absent" },
  LATE:    { short: "L", cls: "bg-amber-400 text-white",   label: "Late" },
  EXCUSED: { short: "E", cls: "bg-slate-400 text-white",   label: "Excused" },
};

type ClassRow = { id: string; name: string; startTime: string; endTime: string; days: number; marks: number; attended: number; students: number; low: number };
type Student = { id: string; leadId: string; studentName: string; phone: string; studentStatus: string | null };
type Rec = { leadId: string; date: string; status: Mark };
type Overview = { month: string; low: number; classes: ClassRow[] };
type Detail = { month: string; low: number; shift: { id: string; name: string; startTime: string; endTime: string }; students: Student[]; records: Rec[]; days: string[] };

const STATUS_BADGE: Record<string, string> = {
  HOLD: "bg-gray-100 text-gray-600", TRIAL: "bg-yellow-100 text-yellow-700",
  COMPLETE: "bg-blue-100 text-blue-700", DROPPED: "bg-red-100 text-red-600",
};
const STATUS_NAME: Record<string, string> = { HOLD: "Hold", TRIAL: "Trial", COMPLETE: "Completed", DROPPED: "Dropped" };

function rateColor(pct: number | null) {
  if (pct === null) return "text-gray-400";
  return pct >= 80 ? "text-emerald-600" : pct >= 75 ? "text-amber-600" : "text-red-600";
}
function barColor(pct: number) { return pct >= 80 ? "bg-emerald-500" : pct >= 75 ? "bg-amber-400" : "bg-red-500"; }
const monthLabel = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
function shiftMonth(m: string, n: number) {
  const d = new Date(`${m}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 7);
}
const weekdayShort = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "narrow", timeZone: "UTC" });

/** Monthly attendance history: all classes at a glance, then a per-class grid with each student's rate. */
export default function AttendanceHistoryClient() {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const thisMonth = nepalToday().slice(0, 7);
  const m = sp.get("month");
  const month = m && /^\d{4}-\d{2}$/.test(m) && m <= thisMonth ? m : thisMonth;
  const shiftId = sp.get("shiftId") || "";

  const go = useCallback((patch: Record<string, string | null>) => {
    const p = new URLSearchParams(window.location.search);
    p.set("tab", "history");
    for (const [k, v] of Object.entries(patch)) { if (v) p.set(k, v); else p.delete(k); }
    if (p.get("month") === nepalToday().slice(0, 7)) p.delete("month");
    router.replace(`${pathname}?${p.toString()}`, { scroll: false });
  }, [pathname, router]);

  const monthBar = (
    <div className="flex items-center gap-1">
      <Button variant="outline" size="sm" className="h-8 w-8 p-0" onClick={() => go({ month: shiftMonth(month, -1) })} title="Previous month"><ChevronLeft size={14} /></Button>
      <label className="relative h-8 px-3 rounded-lg border border-gray-200 bg-white text-sm font-medium flex items-center gap-1.5 cursor-pointer min-w-[150px] justify-center">
        <CalendarDays size={13} className="text-gray-400" />{monthLabel(month)}
        <input type="month" value={month} max={thisMonth} onChange={(e) => e.target.value && go({ month: e.target.value })}
          className="absolute inset-0 opacity-0 cursor-pointer" aria-label="Pick month" />
      </label>
      <Button variant="outline" size="sm" className="h-8 w-8 p-0" disabled={month >= thisMonth} onClick={() => go({ month: shiftMonth(month, 1) })} title="Next month"><ChevronRight size={14} /></Button>
    </div>
  );

  return shiftId
    ? <ClassHistory shiftId={shiftId} month={month} monthBar={monthBar} onBack={() => go({ shiftId: null })} />
    : <Classes month={month} monthBar={monthBar} onOpen={(id) => go({ shiftId: id })} />;
}

/* ───────────── All classes ───────────── */

function Classes({ month, monthBar, onOpen }: { month: string; monthBar: React.ReactNode; onOpen: (id: string) => void }) {
  const { data, isLoading } = useQuery<Overview>({
    queryKey: ["attendance-history", month],
    queryFn: () => fetch(`/api/attendance/report?month=${month}`).then((r) => r.json()),
    staleTime: 60_000,
    placeholderData: (prev) => prev,
  });
  const classes = data?.classes ?? [];
  const totals = classes.reduce((t, c) => ({ marks: t.marks + c.marks, attended: t.attended + c.attended, low: t.low + c.low, days: t.days + c.days }), { marks: 0, attended: 0, low: 0, days: 0 });
  const overall = totals.marks ? Math.round((totals.attended / totals.marks) * 100) : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-gray-500">Attendance by class for the month</p>
        {monthBar}
      </div>

      <div className="grid grid-cols-3 gap-3">
        <Stat label="Overall attendance" value={overall === null ? "—" : `${overall}%`} cls={rateColor(overall)} />
        <Stat label="Class days marked" value={String(totals.days)} />
        <Stat label="Below 75%" value={String(totals.low)} cls={totals.low ? "text-red-600" : "text-gray-900"} />
      </div>

      {isLoading && !data ? (
        <div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-16 rounded-xl" />)}</div>
      ) : (
        <div className="bg-white rounded-2xl border border-gray-200 divide-y divide-gray-100">
          {classes.map((c) => {
            const pct = c.marks ? Math.round((c.attended / c.marks) * 100) : null;
            return (
              <button key={c.id} onClick={() => onOpen(c.id)} className="w-full text-left flex items-center gap-4 px-4 py-3 hover:bg-gray-50 transition-colors">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-gray-900 truncate">{c.name}</p>
                  <p className="text-xs text-gray-500 flex items-center gap-1"><Clock size={11} />{c.startTime}–{c.endTime}
                    <span className="text-gray-300 mx-1">·</span>{c.days ? `${c.days} days marked · ${c.students} students` : "No attendance this month"}</p>
                </div>
                {c.low > 0 && (
                  <span className="hidden sm:inline-flex items-center gap-1 text-xs font-medium text-red-600 bg-red-50 px-2 py-0.5 rounded-full">
                    <AlertTriangle size={11} />{c.low} below 75%
                  </span>
                )}
                <div className="w-24 sm:w-32">
                  {pct === null ? <p className="text-xs text-gray-300 text-right">—</p> : (
                    <>
                      <p className={cn("text-sm font-bold text-right tabular-nums", rateColor(pct))}>{pct}%</p>
                      <div className="h-1.5 rounded-full bg-gray-100 overflow-hidden mt-1"><div className={cn("h-full rounded-full", barColor(pct))} style={{ width: `${pct}%` }} /></div>
                    </>
                  )}
                </div>
                <ChevronRight size={16} className="text-gray-300" />
              </button>
            );
          })}
          {classes.length === 0 && <p className="px-4 py-10 text-sm text-gray-400 text-center">No classes.</p>}
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, cls }: { label: string; value: string; cls?: string }) {
  return (
    <div className="bg-white rounded-2xl border border-gray-200 p-3 sm:p-4">
      <p className="text-[11px] sm:text-xs text-gray-500">{label}</p>
      <p className={cn("text-xl sm:text-2xl font-bold tabular-nums mt-0.5", cls ?? "text-gray-900")}>{value}</p>
    </div>
  );
}

/* ───────────── One class ───────────── */

type Sort = "name" | "rate";

function ClassHistory({ shiftId, month, monthBar, onBack }: { shiftId: string; month: string; monthBar: React.ReactNode; onBack: () => void }) {
  const [sort, setSort] = useState<Sort>("name");
  const [lowOnly, setLowOnly] = useState(false);
  const pathname = usePathname();

  const { data, isLoading, isError } = useQuery<Detail>({
    queryKey: ["attendance-history", month, shiftId],
    queryFn: async () => {
      const r = await fetch(`/api/attendance/report?month=${month}&shiftId=${shiftId}`);
      if (!r.ok) throw new Error("load failed");
      return r.json();
    },
    staleTime: 60_000,
    placeholderData: (prev) => (prev?.shift?.id === shiftId ? prev : undefined),
  });

  const low = data?.low ?? 0.75;
  const rows = useMemo(() => {
    if (!data) return [];
    const byLead = new Map<string, Record<string, Mark>>();
    for (const r of data.records) {
      if (!byLead.has(r.leadId)) byLead.set(r.leadId, {});
      byLead.get(r.leadId)![r.date] = r.status;
    }
    return data.students.map((s) => {
      const marks = byLead.get(s.id) ?? {};
      const c = { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0 };
      for (const v of Object.values(marks)) c[v]++;
      const marked = c.PRESENT + c.ABSENT + c.LATE + c.EXCUSED;
      const pct = marked ? Math.round(((c.PRESENT + c.LATE) / marked) * 100) : null;
      return { ...s, marks, c, marked, pct };
    });
  }, [data]);

  const shown = useMemo(() => {
    let r = lowOnly ? rows.filter((x) => x.pct !== null && x.pct < low * 100) : rows;
    if (sort === "rate") r = [...r].sort((a, b) => (a.pct ?? 101) - (b.pct ?? 101));
    return r;
  }, [rows, lowOnly, sort, low]);
  const days = data?.days ?? [];
  const lowCount = rows.filter((x) => x.pct !== null && x.pct < low * 100).length;
  const totalMarked = rows.reduce((s, r) => s + r.marked, 0);
  const totalAttended = rows.reduce((s, r) => s + r.c.PRESENT + r.c.LATE, 0);
  const overall = totalMarked ? Math.round((totalAttended / totalMarked) * 100) : null;

  function exportCsv() {
    if (!data) return;
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const head = ["Student", "ID", "Status", ...days, "Present", "Absent", "Late", "Excused", "Attendance %"];
    const lines = rows.map((r) => [
      r.studentName, r.leadId, r.studentStatus ?? "", ...days.map((d) => (r.marks[d] ? CELL[r.marks[d]].short : "")),
      r.c.PRESENT, r.c.ABSENT, r.c.LATE, r.c.EXCUSED, r.pct ?? "",
    ].map(esc).join(","));
    const blob = new Blob([[head.map(esc).join(","), ...lines].join("\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `attendance-${data.shift.name.replace(/\W+/g, "-")}-${month}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  if (isError) {
    return (
      <div className="text-center py-14 bg-white rounded-2xl border">
        <p className="text-sm text-gray-500">Couldn&apos;t load this class.</p>
        <Button variant="outline" size="sm" className="mt-3" onClick={onBack}>Back to classes</Button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" className="h-8 gap-1" onClick={onBack}><ArrowLeft size={14} />All classes</Button>
        <div className="min-w-0 mr-auto">
          <p className="font-semibold text-gray-900 truncate">{data?.shift.name ?? "…"}</p>
          {data && (
            <p className="text-xs text-gray-500">
              {days.length} days marked · {rows.length} students
              {overall !== null && <> · <span className={cn("font-semibold", rateColor(overall))}>{overall}% attendance</span></>}
            </p>
          )}
        </div>
        {monthBar}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg border border-gray-200 bg-white p-0.5 text-xs">
          {(["name", "rate"] as Sort[]).map((s) => (
            <button key={s} onClick={() => setSort(s)} className={cn("px-2.5 py-1 rounded-md font-medium", sort === s ? "bg-gray-900 text-white" : "text-gray-600 hover:bg-gray-50")}>
              {s === "name" ? "A–Z" : "Lowest first"}
            </button>
          ))}
        </div>
        <button
          onClick={() => setLowOnly(!lowOnly)}
          disabled={!lowCount}
          className={cn(
            "flex items-center gap-1 px-3 py-1 rounded-full border text-xs font-medium transition-colors disabled:opacity-40",
            lowOnly ? "bg-red-600 text-white border-red-600" : "bg-white text-red-700 border-red-200 hover:bg-red-50",
          )}
        >
          <AlertTriangle size={11} />Below 75% ({lowCount})
        </button>
        <div className="ml-auto flex items-center gap-3">
          <span className="hidden md:flex items-center gap-2 text-[11px] text-gray-500">
            {(Object.keys(CELL) as Mark[]).map((k) => (
              <span key={k} className="flex items-center gap-1"><span className={cn("w-3.5 h-3.5 rounded text-[8px] font-bold flex items-center justify-center", CELL[k].cls)}>{CELL[k].short}</span>{CELL[k].label}</span>
            ))}
          </span>
          <Button variant="outline" size="sm" className="h-8 gap-1 text-xs" onClick={exportCsv} disabled={!rows.length}><Download size={13} />CSV</Button>
        </div>
      </div>

      {isLoading && !data ? (
        <div className="space-y-2">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12 rounded-xl" />)}</div>
      ) : rows.length === 0 ? (
        <div className="text-center py-12 bg-white rounded-2xl border">
          <Users size={30} className="mx-auto text-gray-300 mb-2" />
          <p className="text-sm text-gray-500">No students in this class.</p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="text-xs min-w-full">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50/60">
                  <th className="text-left px-3 py-2 font-medium text-gray-500 sticky left-0 bg-gray-50 z-10 min-w-[170px]">Student</th>
                  <th className="px-2 py-2 font-medium text-gray-500 text-right min-w-[64px]">Rate</th>
                  {days.map((d) => (
                    <th key={d} className="px-0.5 py-1 font-medium text-gray-400 min-w-[28px]">
                      {/* Jump to the marking sheet for that day to correct it */}
                      <Link
                        href={`${pathname}?shiftId=${shiftId}&date=${d}`}
                        title={`Edit marks for ${d}`}
                        className="flex flex-col items-center rounded hover:bg-blue-50 hover:text-blue-700 px-1 py-0.5"
                      >
                        <span className="text-[9px] leading-none">{weekdayShort(d)}</span>
                        <span className="leading-tight">{Number(d.slice(8))}</span>
                      </Link>
                    </th>
                  ))}
                  <th className="px-2 py-2 font-medium text-gray-500 whitespace-nowrap">P · A · L · E</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {shown.map((r) => (
                  <tr key={r.id} className="hover:bg-gray-50/60">
                    <td className="px-3 py-2 sticky left-0 bg-white z-10">
                      <div className="flex items-center gap-1.5">
                        <Link href={`/leads/${r.id}`} className="font-medium text-gray-900 hover:text-blue-700 truncate max-w-[130px]">{r.studentName}</Link>
                        {r.studentStatus && STATUS_NAME[r.studentStatus] && (
                          <span className={cn("text-[9px] font-medium px-1.5 rounded-full", STATUS_BADGE[r.studentStatus])}>{STATUS_NAME[r.studentStatus]}</span>
                        )}
                      </div>
                    </td>
                    <td className={cn("px-2 py-2 text-right font-bold tabular-nums", rateColor(r.pct))}>{r.pct === null ? "—" : `${r.pct}%`}</td>
                    {days.map((d) => {
                      const v = r.marks[d];
                      return (
                        <td key={d} className="px-0.5 py-1 text-center">
                          {v ? (
                            <span title={`${CELL[v].label} · ${d}`} className={cn("inline-flex w-5 h-5 rounded items-center justify-center text-[9px] font-bold", CELL[v].cls)}>{CELL[v].short}</span>
                          ) : <span className="text-gray-200">·</span>}
                        </td>
                      );
                    })}
                    <td className="px-2 py-2 text-gray-500 whitespace-nowrap tabular-nums">
                      <span className="text-emerald-600">{r.c.PRESENT}</span> · <span className="text-red-600">{r.c.ABSENT}</span> · <span className="text-amber-600">{r.c.LATE}</span> · {r.c.EXCUSED}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {days.length === 0 && <p className="px-4 py-6 text-sm text-gray-400 text-center border-t border-gray-100">No attendance marked for this class in {monthLabel(month)} yet.</p>}
        </div>
      )}
      <p className="text-[11px] text-gray-400">Rate = present or late ÷ days the student was marked. Click a date to correct that day&apos;s marks.</p>
    </div>
  );
}
