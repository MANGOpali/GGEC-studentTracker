"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Search, X, ChevronLeft, ChevronRight, Phone, Calendar, Clock, AlertTriangle, Wallet, UserX,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/use-toast";
import { cn, formatDate, LEAD_TYPE_LABELS, LEAD_TYPE_COLORS } from "@/lib/utils";
import { useFloatingMenu } from "@/lib/useFloatingMenu";

interface Student {
  id: string; leadId: string; studentName: string; phone: string;
  status: string; leadType: string; createdAt: string;
  nextFollowUpAt: string | null;
  studentStatus: string | null;
  teacher: { id: string; name: string } | null;
  shift: { id: string; name: string; startTime: string; endTime: string } | null;
  attendance: { marked: number; attended: number; lastPresent: string | null };
  fee: { net: number; paid: number; balance: number } | null;
}

type Ref = { id: string; name: string };

const STATUS_TABS = [
  { key: "",         label: "All" },
  { key: "ACTIVE",   label: "Active" },
  { key: "TRIAL",    label: "Trial" },
  { key: "HOLD",     label: "On hold" },
  { key: "NONE",     label: "Not set" },
  { key: "COMPLETE", label: "Completed" },
  { key: "DROPPED",  label: "Dropped" },
];

const STATUS_STYLE: Record<string, string> = {
  TRIAL:    "bg-yellow-100 text-yellow-700 border-yellow-200",
  ACTIVE:   "bg-green-100 text-green-700 border-green-200",
  HOLD:     "bg-gray-100 text-gray-600 border-gray-200",
  COMPLETE: "bg-blue-100 text-blue-700 border-blue-200",
  DROPPED:  "bg-red-100 text-red-600 border-red-200",
};
const STATUS_NAME: Record<string, string> = {
  TRIAL: "Trial", ACTIVE: "Active", HOLD: "Hold", COMPLETE: "Complete", DROPPED: "Dropped",
};

const CLASS_CHIPS = [
  { key: "",             label: "All classes" },
  { key: "IELTS_CLASS",  label: "IELTS" },
  { key: "PTE_CLASS",    label: "PTE" },
  { key: "DATE_BOOKING", label: "Date Booking" },
];

const ATTENTION = [
  { key: "dues",       label: "Fee dues" },
  { key: "no_teacher", label: "No teacher" },
  { key: "no_shift",   label: "No shift" },
  { key: "absent",     label: "Absent 7+ days" },
];
// Teachers don't see fees or assign teachers, so those filters are hidden for them
const TEACHER_ATTENTION = ["no_shift", "absent"];

const npr = (n: number) => `NPR ${Math.round(n).toLocaleString()}`;

function StatusPill({ value, onChange }: { value: string | null; onChange: (v: string) => void }) {
  const { open, setOpen, toggle, ref, btnRef, style } = useFloatingMenu({ width: 140 });
  return (
    <div ref={ref} className="relative">
      <button
        ref={btnRef}
        onClick={toggle}
        aria-haspopup="menu"
        aria-expanded={open}
        className={cn(
          "text-[11px] font-medium px-2.5 py-1 rounded-full border transition-colors whitespace-nowrap",
          value ? STATUS_STYLE[value] : "bg-gray-50 text-gray-400 border-dashed border-gray-300 hover:border-gray-400",
        )}
      >
        {value ? STATUS_NAME[value] : "Set status"}
      </button>
      {open && (
        <div role="menu" style={style} className="fixed z-[60] bg-white border border-gray-200 rounded-xl shadow-lg py-1">
          <button onClick={() => { onChange(""); setOpen(false); }} className="w-full text-left px-3 py-1.5 text-xs text-gray-400 hover:bg-gray-50">Not set</button>
          {Object.entries(STATUS_NAME).map(([v, label]) => (
            <button key={v} onClick={() => { onChange(v); setOpen(false); }}
              className={cn("w-full text-left px-3 py-1.5 text-xs hover:bg-gray-50", value === v ? "font-semibold text-gray-900" : "text-gray-700")}>
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function AttendanceBadge({ a }: { a: Student["attendance"] }) {
  if (a.marked === 0) return <span className="text-[11px] text-gray-300">No attendance (30d)</span>;
  const pct = Math.round((a.attended / a.marked) * 100);
  const cls = pct >= 80 ? "text-emerald-600" : pct >= 50 ? "text-amber-600" : "text-red-600";
  return (
    <span className="text-[11px] text-gray-500" title="Last 30 days">
      <span className={cn("font-semibold", cls)}>{pct}%</span> present · {a.attended}/{a.marked}
      {a.lastPresent && <span className="text-gray-400"> · last {formatDate(a.lastPresent)}</span>}
    </span>
  );
}

function FeeBadge({ s }: { s: Student }) {
  if (s.leadType === "DATE_BOOKING") return null;
  if (!s.fee) {
    return <Link href={`/leads/${s.id}#fees`} className="text-[11px] text-gray-400 hover:text-blue-600 whitespace-nowrap">No fee set</Link>;
  }
  if (s.fee.balance <= 0) {
    return <Link href={`/leads/${s.id}#fees`} className="text-[11px] font-medium text-emerald-600 whitespace-nowrap">Paid</Link>;
  }
  return (
    <Link href={`/leads/${s.id}#fees`} className="text-[11px] font-semibold text-red-600 hover:underline whitespace-nowrap">
      Due {npr(s.fee.balance)}
    </Link>
  );
}

type Role = "ADMIN" | "RECEPTIONIST" | "TEACHER";

export default function StudentsClient(props: { role: Role }) {
  return (
    <Suspense fallback={<Skeleton className="h-96 rounded-2xl" />}>
      <Students {...props} />
    </Suspense>
  );
}

function Students({ role }: { role: Role }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const qs = sp.toString();
  const isTeacher = role === "TEACHER";
  const base = role === "ADMIN" ? "/admin" : role === "TEACHER" ? "/teacher" : "/reception";
  const attentionChips = isTeacher ? ATTENTION.filter((a) => TEACHER_ATTENTION.includes(a.key)) : ATTENTION;

  const page = Math.max(1, Number(sp.get("page")) || 1);
  const studentStatus = sp.get("studentStatus") || "";
  const leadType = sp.get("leadType") || "";
  const shiftId = sp.get("shiftId") || "";
  const teacherId = sp.get("teacherId") || "";
  const attention = sp.get("attention") || "";
  const urlSearch = sp.get("search") || "";

  const [search, setSearch] = useState(urlSearch);
  const [followUpLead, setFollowUpLead] = useState<Student | null>(null);
  const [followUpDate, setFollowUpDate] = useState("");
  const [followUpNote, setFollowUpNote] = useState("");
  const [savingFollowUp, setSavingFollowUp] = useState(false);

  const updateParams = useCallback((patch: Record<string, string | null>) => {
    const p = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(patch)) { if (v) p.set(k, v); else p.delete(k); }
    if (!("page" in patch)) p.delete("page");
    const next = p.toString();
    router.replace(next ? `${pathname}?${next}` : pathname, { scroll: false });
  }, [pathname, router]);

  useEffect(() => { setSearch(urlSearch); }, [urlSearch]);
  useEffect(() => {
    if (search === urlSearch) return;
    const t = setTimeout(() => updateParams({ search: search.trim() || null }), 400);
    return () => clearTimeout(t);
  }, [search, urlSearch, updateParams]);

  const { data: refData } = useQuery({
    queryKey: ["reference"],
    queryFn: () => fetch("/api/reference").then((r) => r.json()),
    staleTime: 600_000,
  });
  const shifts: (Ref & { startTime?: string; endTime?: string })[] = refData?.shifts ?? [];
  const teachers: Ref[] = refData?.teachers ?? [];

  const { data, isLoading } = useQuery({
    queryKey: ["students", qs],
    queryFn: () => fetch(`/api/students?${qs}`).then((r) => r.json()),
    staleTime: 30_000,
    placeholderData: (prev) => prev,
  });

  const students: Student[] = data?.data ?? [];
  const total: number = data?.total ?? 0;
  const totalPages: number = data?.totalPages ?? 1;
  const pageSize: number = data?.pageSize ?? 25;
  const counts: Record<string, number> = data?.counts ?? {};
  const hasFilters = !!(urlSearch || leadType || shiftId || teacherId || attention || studentStatus);

  async function updateField(id: string, field: string, value: string) {
    const res = await fetch(`/api/leads/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ [field]: value }),
    });
    if (!res.ok) {
      toast({ variant: "destructive", title: "Could not update", description: "You may not have permission to edit this student." });
    }
    queryClient.invalidateQueries({ queryKey: ["students"] });
  }

  async function saveFollowUp() {
    if (!followUpLead || !followUpDate) return;
    setSavingFollowUp(true);
    try {
      const res = await fetch(`/api/leads/${followUpLead.id}/followup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nextFollowUpAt: new Date(followUpDate).toISOString(), notes: followUpNote }),
      });
      if (res.ok) {
        queryClient.invalidateQueries({ queryKey: ["students"] });
        toast({ title: "Follow-up scheduled" });
        setFollowUpLead(null); setFollowUpDate(""); setFollowUpNote("");
      } else {
        toast({ variant: "destructive", title: "Could not schedule follow-up" });
      }
    } finally { setSavingFollowUp(false); }
  }

  const whatsapp = (phone: string) => {
    const d = phone.replace(/\D/g, "");
    return `https://wa.me/${d.length === 10 ? `977${d}` : d}`;
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{isTeacher ? "My Students" : "Students"}</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            {isLoading ? "Loading…" : `${total.toLocaleString()} ${hasFilters ? "matching" : isTeacher ? "students assigned to you" : "class students"}`}
          </p>
        </div>
        <div className="flex gap-2">
          <Link href={`${base}/attendance`}>
            <Button variant="outline" size="sm">Attendance</Button>
          </Link>
          <Link href={isTeacher ? "/teacher/leads/new" : "/leads/new"}><Button size="sm">{isTeacher ? "+ Add Lead" : "+ Add Student"}</Button></Link>
        </div>
      </div>

      {/* Status tabs */}
      <div className="flex gap-1 overflow-x-auto no-scrollbar border-b border-gray-200">
        {STATUS_TABS.map((t) => {
          const active = studentStatus === t.key;
          const count = counts[t.key || "ALL"];
          return (
            <button
              key={t.key || "all"}
              onClick={() => updateParams({ studentStatus: t.key || null })}
              className={cn(
                "flex items-center gap-1.5 px-3 py-2 text-sm font-medium whitespace-nowrap border-b-2 -mb-px transition-colors",
                active ? "border-blue-600 text-blue-700" : "border-transparent text-gray-500 hover:text-gray-800",
              )}
            >
              {t.label}
              {count !== undefined && (
                <span className={cn("text-[11px] px-1.5 py-0.5 rounded-full tabular-nums", active ? "bg-blue-100 text-blue-700" : "bg-gray-100 text-gray-500")}>
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Class chips + needs attention */}
      <div className="flex flex-wrap gap-2 items-center">
        {CLASS_CHIPS.map((c) => (
          <button
            key={c.key || "all"}
            onClick={() => updateParams({ leadType: c.key || null })}
            className={cn(
              "px-3 py-1 rounded-full border text-xs font-medium transition-colors",
              leadType === c.key ? "bg-gray-900 text-white border-gray-900" : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50",
            )}
          >
            {c.label}
          </button>
        ))}
        <span className="w-px h-5 bg-gray-200 mx-1" />
        {attentionChips.map((a) => (
          <button
            key={a.key}
            onClick={() => updateParams({ attention: attention === a.key ? null : a.key })}
            className={cn(
              "flex items-center gap-1 px-3 py-1 rounded-full border text-xs font-medium transition-colors",
              attention === a.key ? "bg-orange-500 text-white border-orange-500" : "bg-white text-orange-700 border-orange-200 hover:bg-orange-50",
            )}
          >
            {a.key === "dues" ? <Wallet size={11} /> : a.key === "absent" ? <UserX size={11} /> : <AlertTriangle size={11} />}
            {a.label}
          </button>
        ))}
      </div>

      {/* Search + selects */}
      <div className="flex flex-wrap gap-2 items-center">
        <div className="relative flex-1 min-w-[200px]">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <Input placeholder="Search name, phone or ID…" value={search} onChange={(e) => setSearch(e.target.value)} className="pl-8 h-9 text-sm bg-white" />
          {search && <button onClick={() => setSearch("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"><X size={13} /></button>}
        </div>
        <Select value={shiftId || "all"} onValueChange={(v) => updateParams({ shiftId: v === "all" ? null : v })}>
          <SelectTrigger className="h-9 text-sm w-40 bg-white"><SelectValue placeholder="All shifts" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All shifts</SelectItem>
            {shifts.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
          </SelectContent>
        </Select>
        {!isTeacher && (
        <Select value={teacherId || "all"} onValueChange={(v) => updateParams({ teacherId: v === "all" ? null : v })}>
          <SelectTrigger className="h-9 text-sm w-40 bg-white"><SelectValue placeholder="All teachers" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All teachers</SelectItem>
            {teachers.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
          </SelectContent>
        </Select>
        )}
        {hasFilters && (
          <Button variant="ghost" size="sm" onClick={() => { setSearch(""); router.replace(pathname, { scroll: false }); }} className="text-gray-500 h-9">
            <X size={13} className="mr-1" />Clear
          </Button>
        )}
      </div>

      {/* List */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        {isLoading ? (
          <div className="divide-y">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 px-4 py-3">
                <Skeleton className="w-9 h-9 rounded-full flex-shrink-0" />
                <div className="flex-1 space-y-1.5"><Skeleton className="h-3.5 w-40" /><Skeleton className="h-3 w-28" /></div>
                <Skeleton className="h-6 w-16 rounded-full" />
              </div>
            ))}
          </div>
        ) : students.length === 0 ? (
          <div className="text-center py-14 text-gray-400">
            <Search size={28} className="mx-auto mb-2 opacity-30" />
            <p className="text-sm font-medium">{hasFilters ? "No students match" : "No class students yet"}</p>
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {students.map((s) => {
              const overdue = s.nextFollowUpAt && new Date(s.nextFollowUpAt) < new Date();
              return (
                <div key={s.id} className="flex flex-col md:flex-row md:items-center gap-3 px-4 py-3 hover:bg-gray-50 transition-colors">
                  {/* Identity */}
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-blue-100 text-blue-700 font-bold text-sm flex items-center justify-center flex-shrink-0">
                      {s.studentName.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <Link href={`/leads/${s.id}`} className="font-semibold text-gray-900 text-sm hover:text-blue-700">{s.studentName}</Link>
                        <span className="text-[10px] font-mono text-gray-400 bg-gray-100 px-1.5 py-0.5 rounded">{s.leadId}</span>
                        <span className={cn("text-[10px] font-medium px-1.5 py-0.5 rounded-full", LEAD_TYPE_COLORS[s.leadType] ?? "bg-gray-100 text-gray-600")}>
                          {LEAD_TYPE_LABELS[s.leadType] ?? s.leadType}
                        </span>
                      </div>
                      <div className="flex items-center gap-x-3 gap-y-0.5 mt-1 flex-wrap">
                        <AttendanceBadge a={s.attendance} />
                        {!isTeacher && <FeeBadge s={s} />}
                        {s.nextFollowUpAt && (
                          <span className={cn("text-[11px]", overdue ? "text-red-500 font-medium" : "text-gray-400")}>
                            {overdue ? "⚠ " : ""}Follow-up {formatDate(s.nextFollowUpAt)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Shift + teacher (editable; teachers see their shift read-only) */}
                  {isTeacher ? (
                    <div className="md:w-[180px] flex-shrink-0">
                      {s.shift ? (
                        <span className="inline-flex items-center gap-1 text-[11px] text-gray-600 bg-gray-100 px-2 py-1 rounded-lg">
                          <Clock size={11} />{s.shift.name} · {s.shift.startTime}–{s.shift.endTime}
                        </span>
                      ) : (
                        <span className="text-[11px] text-orange-600">No shift — ask reception</span>
                      )}
                    </div>
                  ) : (
                  <div className="flex items-center gap-2 md:w-[300px] flex-shrink-0">
                    <div className="relative flex-1">
                      <Clock size={11} className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                      <select
                        value={s.shift?.id ?? ""}
                        onChange={(e) => updateField(s.id, "shiftId", e.target.value)}
                        className={cn("w-full h-7 pl-6 pr-1 text-[11px] rounded-lg border bg-white cursor-pointer", s.shift ? "border-gray-200 text-gray-700" : "border-dashed border-orange-300 text-orange-600")}
                        title="Shift"
                      >
                        <option value="">No shift</option>
                        {shifts.map((sh) => (
                          <option key={sh.id} value={sh.id}>{sh.name}{sh.startTime ? ` ${sh.startTime}–${sh.endTime}` : ""}</option>
                        ))}
                      </select>
                    </div>
                    <select
                      value={s.teacher?.id ?? ""}
                      onChange={(e) => updateField(s.id, "teacherId", e.target.value)}
                      className={cn("flex-1 h-7 px-1.5 text-[11px] rounded-lg border bg-white cursor-pointer", s.teacher ? "border-gray-200 text-gray-700" : "border-dashed border-orange-300 text-orange-600")}
                      title="Teacher"
                    >
                      <option value="">No teacher</option>
                      {teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                  </div>
                  )}

                  {/* Status + actions */}
                  <div className="flex items-center gap-1 flex-shrink-0 justify-end">
                    <StatusPill value={s.studentStatus} onChange={(v) => updateField(s.id, "studentStatus", v)} />
                    <a href={`tel:${s.phone}`} title={`Call ${s.phone}`} className="p-1.5 rounded-lg text-green-600 hover:bg-green-50"><Phone size={14} /></a>
                    <a href={whatsapp(s.phone)} target="_blank" rel="noopener noreferrer" title="WhatsApp" className="px-1.5 py-1 rounded-lg text-emerald-600 hover:bg-emerald-50 text-[10px] font-bold">WA</a>
                    <button
                      onClick={() => { setFollowUpLead(s); setFollowUpDate(""); setFollowUpNote(""); }}
                      className="p-1.5 rounded-lg text-gray-400 hover:text-purple-600 hover:bg-purple-50 transition-colors"
                      title="Schedule follow-up"
                    >
                      <Calendar size={14} />
                    </button>
                    <Link href={`/leads/${s.id}`}>
                      <Button variant="ghost" size="sm" className="h-7 text-xs text-gray-500 hover:text-blue-600">View</Button>
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Pagination */}
        <div className="flex items-center justify-between px-4 py-3 border-t border-gray-100 bg-gray-50/50">
          <span className="text-xs text-gray-500">
            {total === 0 ? "0" : `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)}`} of {total}
          </span>
          <div className="flex items-center gap-1">
            <Button variant="outline" size="sm" className="h-7 w-7 p-0" disabled={page === 1} onClick={() => updateParams({ page: page - 1 > 1 ? String(page - 1) : null })}><ChevronLeft size={14} /></Button>
            <span className="text-xs text-gray-500 px-2">{page} / {totalPages}</span>
            <Button variant="outline" size="sm" className="h-7 w-7 p-0" disabled={page >= totalPages} onClick={() => updateParams({ page: String(page + 1) })}><ChevronRight size={14} /></Button>
          </div>
        </div>
      </div>

      {/* Follow-up dialog */}
      <Dialog open={!!followUpLead} onOpenChange={(o) => { if (!o) setFollowUpLead(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Schedule Follow-up — {followUpLead?.studentName}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Follow-up Date</Label>
              <input type="datetime-local" value={followUpDate} onChange={(e) => setFollowUpDate(e.target.value)}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div className="space-y-1.5">
              <Label>Note (optional)</Label>
              <Textarea value={followUpNote} onChange={(e) => setFollowUpNote(e.target.value)} placeholder="Add a note…" rows={3} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFollowUpLead(null)}>Cancel</Button>
            <Button onClick={saveFollowUp} disabled={savingFollowUp || !followUpDate}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
