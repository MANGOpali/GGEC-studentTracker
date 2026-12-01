"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Users, BookOpen, PauseCircle, UserX, Phone, MessageCircle } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import KPICard from "@/components/dashboard/KPICard";
import MyTasksWidget from "@/components/tasks/MyTasksWidget";
import { PageHeader, Panel, Avatar, EmptyLine, useGreeting } from "@/components/dashboard/Panel";
import { cn, formatDate } from "@/lib/utils";

type ShiftToday = { id: string; name: string; startTime: string; endTime: string; students: number; markedToday: number; today: boolean };
type Absent = { id: string; leadId: string; studentName: string; phone: string; studentStatus: string; lastPresent: string | null; shiftName: string | null };
type TeacherDash = { counts: Record<string, number>; shifts: ShiftToday[]; absent: Absent[] };

const whatsapp = (phone: string) => {
  const d = phone.replace(/\D/g, "");
  return `https://wa.me/${d.length === 10 ? `977${d}` : d}`;
};

/** Minutes since midnight in Nepal, to tell which class is on now. */
function nepalMinutes() {
  const [h, m] = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kathmandu" }).split(":").map(Number);
  return h * 60 + m;
}
const toMin = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + (m || 0); };

export default function TeacherDashboardClient({ userName }: { userName: string }) {
  const greeting = useGreeting();
  const { data, isLoading } = useQuery<TeacherDash>({
    queryKey: ["teacher-dashboard"],
    queryFn: () => fetch("/api/dashboard/teacher").then((r) => r.json()),
    staleTime: 30_000,
  });

  const c = data?.counts ?? {};
  const todays = (data?.shifts ?? []).filter((s) => s.today);
  const absent = data?.absent ?? [];
  const now = nepalMinutes();
  const marked = todays.reduce((s, x) => s + Math.min(x.markedToday, x.students), 0);
  const expected = todays.reduce((s, x) => s + x.students, 0);

  return (
    <div>
      <PageHeader
        title={greeting.includes(",") ? greeting : `${greeting}, ${userName.split(" ")[0]}`}
        subtitle={isLoading ? " " : todays.length ? `${todays.length} of your classes ${todays.length === 1 ? "is" : "are"} today. ${marked} of ${expected} students marked.` : "No classes today."}
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
        {isLoading ? Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-40 rounded-[22px]" />) : (
          <>
            <KPICard hero title="My students" value={c.ALL ?? 0} icon={Users} href="/teacher/students"
              subtitle={`${(c.ACTIVE ?? 0) + (c.TRIAL ?? 0)} active or on trial`} />
            <KPICard title="Active" value={(c.ACTIVE ?? 0) + (c.TRIAL ?? 0)} icon={BookOpen} color="green" href="/teacher/students?studentStatus=ACTIVE" />
            <KPICard title="On hold" value={c.HOLD ?? 0} icon={PauseCircle} color="amber" href="/teacher/students?studentStatus=HOLD"
              subtitle="Kept out of the attendance sheet" />
            <KPICard title="Missing 7+ days" value={absent.length >= 10 ? "10+" : absent.length} icon={UserX} color="red" href="/teacher/students?attention=absent"
              subtitle={absent.length ? "Worth a quick call" : "Everyone is coming"} />
          </>
        )}
      </div>

      <section className="mb-5">
        <div className="flex items-end justify-between mb-3">
          <h2 className="text-[17px] font-bold">Today&apos;s classes</h2>
          <Link href="/teacher/attendance" className="text-[13px] font-semibold text-[#4F46E5]">Attendance</Link>
        </div>
        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-40 rounded-[22px]" />)}</div>
        ) : todays.length === 0 ? (
          <div className="bg-white rounded-[22px]"><EmptyLine>No classes today</EmptyLine></div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {todays.map((s) => {
              const done = s.students > 0 && s.markedToday >= s.students;
              const live = now >= toMin(s.startTime) && now <= toMin(s.endTime);
              const pct = s.students ? Math.round((Math.min(s.markedToday, s.students) / s.students) * 100) : 0;
              return (
                <article key={s.id} className={cn("bg-white rounded-[22px] p-5 flex flex-col gap-3", live && !done && "ring-[1.5px] ring-[#4F46E5]")}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className={cn("text-xs font-bold", live ? "text-[#4F46E5]" : "text-[#6B7085]")}>{live ? "On now, " : ""}{s.startTime} to {s.endTime}</p>
                      <p className="mt-1 text-lg font-extrabold tracking-tight truncate">{s.name}</p>
                    </div>
                    <span className={cn("text-xs font-bold px-2.5 py-1 rounded-full whitespace-nowrap",
                      done ? "bg-emerald-100 text-emerald-800" : s.markedToday ? "bg-indigo-100 text-indigo-800" : "bg-[#F1F2F6] text-[#4B5065]")}>
                      {done ? "All marked" : `${s.markedToday} of ${s.students}`}
                    </span>
                  </div>
                  <span className="h-2 rounded-full bg-[#ECEEF5]"><span className="block h-2 rounded-full bg-[#4F46E5]" style={{ width: `${pct}%` }} /></span>
                  <Link
                    href={`/teacher/attendance?shiftId=${s.id}`}
                    className={cn("mt-auto flex h-11 items-center justify-center rounded-xl text-sm font-semibold transition-colors",
                      done ? "bg-[#F4F5FB] text-[#14162B] hover:bg-[#ECEEF5]" : "bg-[#4F46E5] text-white hover:bg-[#4338CA]")}
                  >
                    {done ? "Review sheet" : s.markedToday ? "Finish marking" : "Mark now"}
                  </Link>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <Panel className="mb-5" title="Not attending for 7+ days" hint="A short message often brings them back" action={{ href: "/teacher/students?attention=absent", label: "All students" }}>
        {isLoading ? <Skeleton className="h-40" /> : absent.length === 0 ? <EmptyLine>Everyone active has attended this week</EmptyLine> : (
          <ul className="-my-1">
            {absent.map((s) => (
              <li key={s.id} className="flex items-center gap-3 py-3 border-b last:border-0 border-[#F0F1F6]">
                <Avatar name={s.studentName} className="bg-rose-100 text-rose-800" />
                <div className="flex-1 min-w-0">
                  <Link href={`/leads/${s.id}`} className="text-sm font-semibold hover:text-[#4F46E5] truncate block">{s.studentName}</Link>
                  <p className="text-xs text-rose-700">
                    {s.lastPresent ? `Last came ${formatDate(s.lastPresent)}` : "Never marked present"}{s.shiftName ? `, ${s.shiftName}` : ""}
                  </p>
                </div>
                <a href={`tel:${s.phone}`} className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-emerald-100 text-emerald-800 text-[13px] font-semibold hover:bg-emerald-200"><Phone size={14} />Call</a>
                <a href={whatsapp(s.phone)} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp ${s.studentName}`}
                  className="w-9 h-9 rounded-xl bg-[#F4F5FB] text-[#4B5065] flex items-center justify-center hover:bg-[#ECEEF5]"><MessageCircle size={15} /></a>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <MyTasksWidget />
    </div>
  );
}
