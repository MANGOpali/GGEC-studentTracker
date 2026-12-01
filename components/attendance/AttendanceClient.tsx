"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft, CalendarDays, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Clock, CloudOff,
  Loader2, Search, Users, X, AlertTriangle, MessageCircle, Phone, Check,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/use-toast";
import { cn, formatDate } from "@/lib/utils";
import { nepalToday } from "@/lib/nepalTime";
import { MESSAGE_TEMPLATES, whatsappLink } from "@/lib/messageTemplates";

type Mark = "PRESENT" | "ABSENT" | "LATE" | "EXCUSED";
const MARKS: Mark[] = ["PRESENT", "ABSENT", "LATE", "EXCUSED"];
const MARK_UI: Record<Mark, { short: string; label: string; on: string }> = {
  PRESENT: { short: "P", label: "Present", on: "bg-emerald-600 border-emerald-600 text-white" },
  ABSENT:  { short: "A", label: "Absent",  on: "bg-red-600 border-red-600 text-white" },
  LATE:    { short: "L", label: "Late",    on: "bg-amber-500 border-amber-500 text-white" },
  EXCUSED: { short: "E", label: "Excused", on: "bg-slate-500 border-slate-500 text-white" },
};

type ClassCard = {
  id: string; name: string; startTime: string; endTime: string;
  students: number; hold: number; marked: number; present: number; absent: number; runsToday: boolean;
};
type SheetStudent = {
  id: string; leadId: string; studentName: string; phone: string; studentStatus: string | null; leadType: string;
  mark: Mark | null; marked: number; attended: number; lastPresent: string | null; absentStreak: number;
};
type Sheet = { shift: { id: string; name: string; startTime: string; endTime: string }; date: string; students: SheetStudent[] };

function addDays(d: string, n: number) {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}
const dayLabel = (d: string, today: string) =>
  d === today ? "Today" : d === addDays(today, -1) ? "Yesterday"
    : new Date(`${d}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

/** Attendance: a board of today's classes, then a tap-to-mark sheet per class that saves as you go. */
/** `stickyTop` offsets the sticky summary bar below the layout's own sticky header. */
export default function AttendanceClient({ stickyTop = "top-[4.5rem]" }: { stickyTop?: string }) {
  return (
    <Suspense fallback={<Skeleton className="h-64 rounded-2xl" />}>
      <Attendance stickyTop={stickyTop} />
    </Suspense>
  );
}

function Attendance({ stickyTop }: { stickyTop: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const today = nepalToday();
  const shiftId = sp.get("shiftId") || "";
  const dateParam = sp.get("date");
  const date = dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam) && dateParam <= today ? dateParam : today;

  const go = useCallback((patch: Record<string, string | null>) => {
    const p = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(patch)) { if (v) p.set(k, v); else p.delete(k); }
    if (p.get("date") === nepalToday()) p.delete("date");
    const q = p.toString();
    router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
  }, [pathname, router]);

  const dateBar = (
    <div className="flex items-center gap-1">
      <Button variant="outline" size="sm" className="h-8 w-8 p-0" onClick={() => go({ date: addDays(date, -1) })} title="Previous day"><ChevronLeft size={14} /></Button>
      <label className="relative h-8 px-3 rounded-lg border border-gray-200 bg-white text-sm font-medium flex items-center gap-1.5 cursor-pointer">
        <CalendarDays size={13} className="text-gray-400" />{dayLabel(date, today)}
        <input type="date" value={date} max={today} onChange={(e) => e.target.value && go({ date: e.target.value })}
          className="absolute inset-0 opacity-0 cursor-pointer" aria-label="Pick date" />
      </label>
      <Button variant="outline" size="sm" className="h-8 w-8 p-0" disabled={date >= today} onClick={() => go({ date: addDays(date, 1) })} title="Next day"><ChevronRight size={14} /></Button>
      {date !== today && <Button variant="ghost" size="sm" className="h-8 text-xs" onClick={() => go({ date: null })}>Today</Button>}
    </div>
  );

  return shiftId
    ? <ClassSheet key={`${shiftId}|${date}`} stickyTop={stickyTop} shiftId={shiftId} date={date} today={today} dateBar={dateBar} onBack={() => go({ shiftId: null })} />
    : <Board date={date} dateBar={dateBar} onOpen={(id) => go({ shiftId: id })} />;
}

/* ───────────────────────────── Board ───────────────────────────── */

function Board({ date, dateBar, onOpen }: { date: string; dateBar: React.ReactNode; onOpen: (id: string) => void }) {
  const [showOther, setShowOther] = useState(false);
  const { data, isLoading } = useQuery<{ classes: ClassCard[] }>({
    queryKey: ["attendance-board", date],
    queryFn: () => fetch(`/api/attendance/today?date=${date}`).then((r) => r.json()),
    staleTime: 20_000,
    placeholderData: (prev) => prev,
  });
  const classes = data?.classes ?? [];
  const scheduled = classes.filter((c) => c.runsToday && c.students > 0);
  const other = classes.filter((c) => !(c.runsToday && c.students > 0));
  const pending = scheduled.filter((c) => c.marked < c.students).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-gray-500">
          {isLoading ? "Loading classes…" : scheduled.length === 0 ? "No classes scheduled." :
            pending === 0 ? <span className="text-emerald-600 font-medium">All {scheduled.length} classes marked ✓</span> :
            <><span className="font-semibold text-gray-900">{pending}</span> of {scheduled.length} classes still to mark</>}
        </p>
        {dateBar}
      </div>

      {isLoading && !data ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-32 rounded-2xl" />)}</div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {scheduled.map((c) => <ClassTile key={c.id} c={c} onOpen={onOpen} />)}
        </div>
      )}

      {other.length > 0 && (
        <div>
          <button onClick={() => setShowOther(!showOther)} className="text-xs font-medium text-gray-500 hover:text-gray-800 flex items-center gap-1">
            <ChevronDown size={13} className={cn("transition-transform", showOther && "rotate-180")} />
            Other classes ({other.length}) — not scheduled this day or no students
          </button>
          {showOther && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 mt-3">
              {other.map((c) => <ClassTile key={c.id} c={c} onOpen={onOpen} muted />)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function ClassTile({ c, onOpen, muted }: { c: ClassCard; onOpen: (id: string) => void; muted?: boolean }) {
  const done = c.students > 0 && c.marked >= c.students;
  const pct = c.students ? Math.round((c.marked / c.students) * 100) : 0;
  return (
    <button
      onClick={() => onOpen(c.id)}
      className={cn(
        "text-left bg-white rounded-2xl border p-4 transition-all hover:shadow-md focus:outline-none focus:ring-2 focus:ring-blue-500",
        done ? "border-emerald-200" : "border-gray-200", muted && "opacity-70",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold text-gray-900 truncate">{c.name}</p>
          <p className="text-xs text-gray-500 flex items-center gap-1 mt-0.5"><Clock size={11} />{c.startTime}–{c.endTime}</p>
        </div>
        {done ? (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full"><CheckCircle2 size={12} />Done</span>
        ) : c.students > 0 ? (
          <span className="text-[11px] font-semibold text-white bg-blue-600 px-2.5 py-1 rounded-lg">{c.marked ? "Continue" : "Mark"}</span>
        ) : null}
      </div>
      <div className="mt-3 h-1.5 rounded-full bg-gray-100 overflow-hidden">
        <div className={cn("h-full rounded-full", done ? "bg-emerald-500" : "bg-blue-500")} style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-2 flex items-center gap-3 text-xs text-gray-500">
        <span><span className="font-semibold text-gray-800">{c.marked}</span>/{c.students} marked</span>
        {c.marked > 0 && <span className="text-emerald-600">{c.present} present</span>}
        {c.absent > 0 && <span className="text-red-600">{c.absent} absent</span>}
        {c.hold > 0 && <span className="ml-auto text-gray-400">{c.hold} on hold</span>}
      </div>
    </button>
  );
}

/* ───────────────────────────── Class sheet ───────────────────────────── */

type SaveState = "idle" | "saving" | "saved" | "error";

function ClassSheet({ stickyTop, shiftId, date, today, dateBar, onBack }: {
  stickyTop: string; shiftId: string; date: string; today: string; dateBar: React.ReactNode; onBack: () => void;
}) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [marks, setMarks] = useState<Record<string, Mark | null>>({});
  const [save, setSave] = useState<SaveState>("idle");
  const [search, setSearch] = useState("");
  const [showHold, setShowHold] = useState(false);
  const pending = useRef<Map<string, Mark | "CLEAR">>(new Map());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loaded = useRef(false);

  const { data, isLoading, isError } = useQuery<Sheet>({
    queryKey: ["attendance-sheet", shiftId, date],
    queryFn: async () => {
      const r = await fetch(`/api/attendance?shiftId=${shiftId}&date=${date}`);
      if (!r.ok) throw new Error("load failed");
      return r.json();
    },
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
  const { data: me } = useQuery({ queryKey: ["me"], queryFn: () => fetch("/api/auth/me").then((r) => r.json()), staleTime: 5 * 60_000 });

  // Load marks from the server once per sheet; after that local taps are the source of truth
  useEffect(() => {
    if (!data || loaded.current) return;
    loaded.current = true;
    setMarks(Object.fromEntries(data.students.map((s) => [s.id, s.mark])));
  }, [data]);

  const flush = useCallback(async () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    if (pending.current.size === 0) return;
    const batch = new Map(pending.current);
    pending.current.clear();
    setSave("saving");
    try {
      const res = await fetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ records: [...batch].map(([leadId, status]) => ({ leadId, shiftId, date, status })) }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "Save failed");
      const out = await res.json();
      setSave(pending.current.size ? "saving" : "saved");
      if (out.activated) toast({ title: `${out.activated} student${out.activated > 1 ? "s" : ""} set to Active` });
      qc.invalidateQueries({ queryKey: ["attendance-board"] });
      qc.invalidateQueries({ queryKey: ["teacher-dashboard"] });
      qc.invalidateQueries({ queryKey: ["students"] });
    } catch (e) {
      // Put the failed changes back (unless re-tapped since) so Retry sends them
      for (const [k, v] of batch) if (!pending.current.has(k)) pending.current.set(k, v);
      setSave("error");
      toast({ variant: "destructive", title: "Attendance not saved", description: (e as Error).message });
    }
  }, [shiftId, date, qc, toast]);

  const queue = useCallback((changes: Record<string, Mark | null>) => {
    setMarks((m) => ({ ...m, ...changes }));
    for (const [id, v] of Object.entries(changes)) pending.current.set(id, v ?? "CLEAR");
    setSave("saving");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, 500);
  }, [flush]);

  // Save anything still queued when leaving the sheet
  useEffect(() => () => { if (pending.current.size) void flush(); }, [flush]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (pending.current.size) { e.preventDefault(); } };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  const students = data?.students ?? [];
  const active = students.filter((s) => s.studentStatus !== "HOLD");
  const onHold = students.filter((s) => s.studentStatus === "HOLD");
  const q = search.trim().toLowerCase();
  const visible = q ? active.filter((s) => s.studentName.toLowerCase().includes(q) || s.leadId.toLowerCase().includes(q)) : active;

  const counts = useMemo(() => {
    const c = { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0, unmarked: 0 };
    for (const s of active) { const m = marks[s.id]; if (m) c[m]++; else c.unmarked++; }
    return c;
  }, [active, marks]);
  const absentees = students.filter((s) => marks[s.id] === "ABSENT");

  function toggle(id: string, m: Mark) { queue({ [id]: marks[id] === m ? null : m }); }
  function markRest(m: Mark) {
    const changes: Record<string, Mark> = {};
    for (const s of active) if (!marks[s.id]) changes[s.id] = m;
    if (Object.keys(changes).length) queue(changes);
  }

  function missedClass(s: SheetStudent) {
    const t = MESSAGE_TEMPLATES.find((x) => x.key === "missed_class")!;
    const text = t.build({
      studentName: s.studentName, staffName: me?.user?.name ?? "Global Gate", leadType: s.leadType,
      programme: s.leadType === "PTE_CLASS" ? "PTE class" : "IELTS class",
      shift: data ? { name: data.shift.name, startTime: data.shift.startTime, endTime: data.shift.endTime } : null,
    });
    window.open(whatsappLink(s.phone, text), "_blank", "noopener,noreferrer");
    fetch(`/api/leads/${s.id}/message`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ template: "missed_class" }) }).catch(() => {});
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
    <div className="space-y-3 pb-20">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" className="h-8 gap-1" onClick={onBack}><ArrowLeft size={14} />Classes</Button>
        <div className="min-w-0 mr-auto">
          <p className="font-semibold text-gray-900 truncate">{data?.shift.name ?? "…"}</p>
          {data && <p className="text-xs text-gray-500">{data.shift.startTime}–{data.shift.endTime} · {active.length} students</p>}
        </div>
        {dateBar}
      </div>

      {/* Sticky summary + bulk */}
      <div className={cn("sticky z-10 bg-white/95 backdrop-blur rounded-2xl border border-gray-200 p-3 flex flex-wrap items-center gap-2 shadow-sm", stickyTop)}>
        <div className="flex items-center gap-2 text-xs mr-auto">
          <span className="font-semibold text-gray-900 text-sm">{active.length - counts.unmarked}/{active.length}</span>
          <span className="text-emerald-600">P {counts.PRESENT}</span>
          <span className="text-red-600">A {counts.ABSENT}</span>
          <span className="text-amber-600">L {counts.LATE}</span>
          {counts.EXCUSED > 0 && <span className="text-slate-500">E {counts.EXCUSED}</span>}
          <SaveBadge state={save} onRetry={flush} />
        </div>
        {counts.unmarked > 0 && (
          <Button size="sm" className="h-8 bg-emerald-600 hover:bg-emerald-700 gap-1" onClick={() => markRest("PRESENT")}>
            <Check size={14} />Mark {counts.unmarked === active.length ? "all" : `rest (${counts.unmarked})`} present
          </Button>
        )}
      </div>

      {active.length > 12 && (
        <div className="relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Find a student…" className="pl-8 h-9 bg-white" />
          {search && <button onClick={() => setSearch("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400"><X size={13} /></button>}
        </div>
      )}

      {/* Students */}
      {isLoading ? (
        <div className="space-y-2">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-14 rounded-xl" />)}</div>
      ) : active.length === 0 && onHold.length === 0 ? (
        <div className="text-center py-12 bg-white rounded-2xl border">
          <Users size={30} className="mx-auto text-gray-300 mb-2" />
          <p className="text-sm text-gray-500">No students in this class.</p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-gray-200 divide-y divide-gray-100">
          {visible.map((s) => <StudentRow key={s.id} s={s} mark={marks[s.id] ?? null} onMark={(m) => toggle(s.id, m)} />)}
          {visible.length === 0 && <p className="px-4 py-6 text-sm text-gray-400 text-center">No match.</p>}
        </div>
      )}

      {/* On hold — not marked unless someone actually turns up */}
      {onHold.length > 0 && (
        <div className="bg-gray-50 rounded-2xl border border-dashed border-gray-300">
          <button onClick={() => setShowHold(!showHold)} className="w-full flex items-center gap-2 px-4 py-2.5 text-sm text-gray-600">
            <ChevronDown size={14} className={cn("transition-transform", showHold && "rotate-180")} />
            On hold ({onHold.length})
            <span className="text-xs text-gray-400 ml-auto">Marking one present sets them back to Active</span>
          </button>
          {showHold && (
            <div className="divide-y divide-gray-200 border-t border-gray-200">
              {onHold.map((s) => <StudentRow key={s.id} s={s} mark={marks[s.id] ?? null} onMark={(m) => toggle(s.id, m)} />)}
            </div>
          )}
        </div>
      )}

      {/* Follow up on absentees */}
      {absentees.length > 0 && (
        <div className="bg-white rounded-2xl border border-red-200">
          <p className="px-4 pt-3 pb-1 text-sm font-semibold text-red-700 flex items-center gap-1.5"><AlertTriangle size={14} />Absent {date === today ? "today" : `on ${formatDate(date)}`} ({absentees.length})</p>
          <ul className="divide-y divide-gray-100">
            {absentees.map((s) => (
              <li key={s.id} className="flex items-center gap-2 px-4 py-2">
                <span className="text-sm text-gray-800 flex-1 truncate">{s.studentName}</span>
                <a href={`tel:${s.phone}`} title={`Call ${s.phone}`} className="p-1.5 rounded-lg text-green-600 hover:bg-green-50"><Phone size={14} /></a>
                <button onClick={() => missedClass(s)} className="flex items-center gap-1 text-xs font-medium text-emerald-700 border border-emerald-200 hover:bg-emerald-50 px-2 py-1 rounded-lg">
                  <MessageCircle size={13} />Missed class
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function SaveBadge({ state, onRetry }: { state: SaveState; onRetry: () => void }) {
  if (state === "saving") return <span className="flex items-center gap-1 text-gray-400"><Loader2 size={12} className="animate-spin" />Saving…</span>;
  if (state === "saved") return <span className="flex items-center gap-1 text-emerald-600"><CheckCircle2 size={12} />Saved</span>;
  if (state === "error") return (
    <button onClick={onRetry} className="flex items-center gap-1 text-red-600 font-medium hover:underline"><CloudOff size={12} />Not saved — retry</button>
  );
  return <span className="text-gray-400">Tap to mark · saves automatically</span>;
}

function StudentRow({ s, mark, onMark }: { s: SheetStudent; mark: Mark | null; onMark: (m: Mark) => void }) {
  const pct = s.marked ? Math.round((s.attended / s.marked) * 100) : null;
  return (
    <div className={cn("flex items-center gap-3 px-3 sm:px-4 py-2.5 transition-colors", !mark && "bg-blue-50/30")}>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 flex-wrap">
          <Link href={`/leads/${s.id}`} className="text-sm font-medium text-gray-900 hover:text-blue-700 truncate">{s.studentName}</Link>
          {s.studentStatus === "TRIAL" && <span className="text-[10px] font-medium text-yellow-700 bg-yellow-100 px-1.5 rounded-full">Trial</span>}
          {!s.studentStatus && <span className="text-[10px] font-medium text-gray-500 bg-gray-100 px-1.5 rounded-full">New</span>}
        </div>
        <p className="text-[11px] text-gray-400 flex items-center gap-2 flex-wrap">
          {pct === null ? <span>No record yet</span> : (
            <span className={cn(pct >= 80 ? "text-emerald-600" : pct >= 50 ? "text-amber-600" : "text-red-600")}>{pct}% · 30d</span>
          )}
          {s.absentStreak >= 3 && <span className="text-red-600 font-medium">⚠ {s.absentStreak} absences in a row</span>}
          {s.absentStreak < 3 && s.lastPresent && <span>last in {formatDate(s.lastPresent)}</span>}
        </p>
      </div>
      <div className="flex items-center gap-1 flex-shrink-0" role="radiogroup" aria-label={`Attendance for ${s.studentName}`}>
        {MARKS.map((m) => (
          <button
            key={m}
            role="radio"
            aria-checked={mark === m}
            onClick={() => onMark(m)}
            title={mark === m ? `${MARK_UI[m].label} — tap again to clear` : MARK_UI[m].label}
            className={cn(
              "h-9 min-w-9 px-2 rounded-lg border text-xs font-bold transition-colors",
              mark === m ? MARK_UI[m].on : "bg-white border-gray-200 text-gray-400 hover:bg-gray-50 hover:text-gray-700",
            )}
          >
            <span className="sm:hidden">{MARK_UI[m].short}</span>
            <span className="hidden sm:inline">{MARK_UI[m].label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
