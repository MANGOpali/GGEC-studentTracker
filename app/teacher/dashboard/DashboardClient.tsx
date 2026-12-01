"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Users, BookOpen, PauseCircle, UserX, ClipboardList, CheckCircle2, AlertTriangle, Clock, Phone } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import KPICard from "@/components/dashboard/KPICard";
import MyTasksWidget from "@/components/tasks/MyTasksWidget";
import { cn, formatDate } from "@/lib/utils";

function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return "Good Morning";
  if (h < 17) return "Good Afternoon";
  return "Good Evening";
}

type ShiftToday = { id: string; name: string; startTime: string; endTime: string; students: number; markedToday: number; today: boolean };
type Absent = { id: string; leadId: string; studentName: string; phone: string; studentStatus: string; lastPresent: string | null; shiftName: string | null };
type TeacherDash = { counts: Record<string, number>; shifts: ShiftToday[]; absent: Absent[] };

const whatsapp = (phone: string) => {
  const d = phone.replace(/\D/g, "");
  return `https://wa.me/${d.length === 10 ? `977${d}` : d}`;
};

export default function TeacherDashboardClient({ userName }: { userName: string }) {
  const { data, isLoading } = useQuery<TeacherDash>({
    queryKey: ["teacher-dashboard"],
    queryFn: () => fetch("/api/dashboard/teacher").then((r) => r.json()),
    staleTime: 30_000,
  });

  const c = data?.counts ?? {};
  const todays = (data?.shifts ?? []).filter((s) => s.today);
  const absent = data?.absent ?? [];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{getGreeting()}, {userName.split(" ")[0]}!</h1>
          <p className="text-sm text-gray-500 mt-0.5">Your classes and students today.</p>
        </div>
        <p className="text-sm text-gray-400 hidden sm:block">
          {new Date().toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric" })}
        </p>
      </div>

      {/* KPIs — each opens My Students on that tab */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {isLoading ? (
          Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-2xl" />)
        ) : (
          <>
            <KPICard title="My Students" value={c.ALL ?? 0} icon={Users} color="blue" href="/teacher/students" />
            <KPICard title="Active" value={(c.ACTIVE ?? 0) + (c.TRIAL ?? 0)} icon={BookOpen} color="green" href="/teacher/students?studentStatus=ACTIVE" />
            <KPICard title="On Hold" value={c.HOLD ?? 0} icon={PauseCircle} color="amber" href="/teacher/students?studentStatus=HOLD" />
            <KPICard title="Absent 7+ days" value={absent.length >= 10 ? "10+" : absent.length} icon={UserX} color="red" href="/teacher/students?attention=absent" />
          </>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Today's classes */}
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-gray-100">
            <h2 className="font-semibold text-gray-900 flex items-center gap-2"><ClipboardList size={16} className="text-violet-500" />Today&apos;s classes</h2>
            <Link href="/teacher/attendance" className="text-xs text-[#0E356B] hover:underline">Attendance</Link>
          </div>
          {isLoading ? (
            <div className="p-4 space-y-2">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-12 rounded-xl" />)}</div>
          ) : todays.length === 0 ? (
            <p className="px-5 py-8 text-sm text-gray-400 text-center">No classes today.</p>
          ) : (
            <ul className="divide-y divide-gray-100">
              {todays.map((s) => {
                const done = s.markedToday >= s.students && s.students > 0;
                return (
                  <li key={s.id} className="flex items-center gap-3 px-5 py-3">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-900 truncate">{s.name}</p>
                      <p className="text-xs text-gray-500 flex items-center gap-1"><Clock size={11} />{s.startTime}–{s.endTime} · {s.students} students</p>
                    </div>
                    {done ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 bg-emerald-50 px-2 py-1 rounded-full">
                        <CheckCircle2 size={12} />Marked
                      </span>
                    ) : (
                      <Link
                        href={`/teacher/attendance?shiftId=${s.id}`}
                        className="text-xs font-medium text-white bg-violet-600 hover:bg-violet-700 px-3 py-1.5 rounded-lg"
                      >
                        Mark {s.markedToday > 0 ? `(${s.markedToday}/${s.students})` : "now"}
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Absent students */}
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-gray-100">
            <h2 className="font-semibold text-gray-900 flex items-center gap-2"><AlertTriangle size={16} className="text-red-500" />Not attending (7+ days)</h2>
            <Link href="/teacher/students?attention=absent" className="text-xs text-[#0E356B] hover:underline">View all</Link>
          </div>
          {isLoading ? (
            <div className="p-4 space-y-2">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-12 rounded-xl" />)}</div>
          ) : absent.length === 0 ? (
            <p className="px-5 py-8 text-sm text-gray-400 text-center">Everyone active has attended this week. 🎉</p>
          ) : (
            <ul className="divide-y divide-gray-100">
              {absent.map((s) => (
                <li key={s.id} className="flex items-center gap-3 px-5 py-2.5">
                  <div className="flex-1 min-w-0">
                    <Link href={`/leads/${s.id}`} className="text-sm font-medium text-gray-900 hover:text-blue-700 truncate block">{s.studentName}</Link>
                    <p className="text-xs text-gray-500">
                      {s.shiftName ?? "No shift"} · {s.lastPresent ? `last present ${formatDate(s.lastPresent)}` : "never marked present"}
                    </p>
                  </div>
                  <a href={`tel:${s.phone}`} title={`Call ${s.phone}`} className="p-1.5 rounded-lg text-green-600 hover:bg-green-50"><Phone size={14} /></a>
                  <a href={whatsapp(s.phone)} target="_blank" rel="noopener noreferrer" title="WhatsApp" className={cn("px-1.5 py-1 rounded-lg text-emerald-600 hover:bg-emerald-50 text-[10px] font-bold")}>WA</a>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <MyTasksWidget />
    </div>
  );
}
