"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { format, differenceInCalendarDays } from "date-fns";
import { UserPlus, Calendar, Wallet, Clock3, AlertCircle, Phone, GraduationCap } from "lucide-react";
import LogCallDialog, { type CallTarget } from "@/components/leads/LogCallDialog";
import KPICard from "@/components/dashboard/KPICard";
import StatusBadge from "@/components/leads/StatusBadge";
import MyTasksWidget from "@/components/tasks/MyTasksWidget";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader, Panel, AttentionStrip, Avatar, EmptyLine, useGreeting } from "@/components/dashboard/Panel";
import { cn, formatDate } from "@/lib/utils";
import { nepalToday } from "@/lib/nepalTime";
import CountryFlag from "@/components/ui/CountryFlag";

interface Lead {
  id: string; leadId: string; studentName: string; phone: string; status: string;
  createdAt: string; nextFollowUpAt: string | null; country: { name: string } | null;
}
interface FeesSummary {
  collectedToday: number; paymentsToday: number; studentsWithDues: number; totalOutstanding: number;
  topDues: { id: string; leadId: string; studentName: string; phone: string; balance: number }[];
  installmentsOverdue: number; installmentsDueThisWeek: number;
  dueInstallments: { leadDbId: string; studentName: string; phone: string; dueDate: string; remaining: number; overdue: boolean }[];
}
interface ClassRow { id: string; name: string; startTime: string; endTime: string; students: number; marked: number; runsToday: boolean }

const L = "/reception/leads";
const npr = (n: number) => `NPR ${Math.round(n).toLocaleString()}`;
const fetchJson = (url: string) => fetch(url).then((r) => r.json());

export default function ReceptionDashboardClient() {
  const greeting = useGreeting();
  const [callTarget, setCallTarget] = useState<CallTarget | null>(null);
  const today = nepalToday();

  const { data: stats } = useQuery({ queryKey: ["dashboard-stats"], queryFn: () => fetchJson("/api/dashboard/stats"), staleTime: 30_000 });
  const { data: overdueData, isLoading: overdueLoading } = useQuery({ queryKey: ["leads", "reception-overdue"], queryFn: () => fetchJson("/api/leads?stage=overdue&pageSize=5"), staleTime: 30_000 });
  const { data: dueData, isLoading: dueLoading } = useQuery({ queryKey: ["leads", "reception-due-today"], queryFn: () => fetchJson("/api/leads?stage=due_today&pageSize=6"), staleTime: 30_000 });
  const { data: newData, isLoading: newLoading } = useQuery({ queryKey: ["leads", "reception-new-today", today], queryFn: () => fetchJson(`/api/leads?dateFrom=${today}&dateTo=${today}&pageSize=6`), staleTime: 30_000 });
  const { data: fees } = useQuery<FeesSummary>({ queryKey: ["fees-summary"], queryFn: () => fetchJson("/api/dashboard/fees-summary"), staleTime: 60_000 });
  const { data: board } = useQuery<{ classes: ClassRow[] }>({ queryKey: ["attendance-today", today], queryFn: () => fetchJson("/api/attendance/today"), staleTime: 60_000 });

  const followUps: Lead[] = [...(overdueData?.data ?? []), ...(dueData?.data ?? [])];
  const newToday: Lead[] = newData?.data ?? [];
  const classes = (board?.classes ?? []).filter((c) => c.runsToday && c.students > 0);
  const dues = fees?.dueInstallments.length
    ? fees.dueInstallments.map((d) => ({ id: d.leadDbId, name: d.studentName, amount: d.remaining, note: d.overdue ? `Was due ${formatDate(d.dueDate)}` : `Due ${formatDate(d.dueDate)}`, late: d.overdue }))
    : (fees?.topDues ?? []).map((d) => ({ id: d.id, name: d.studentName, amount: d.balance, note: "No instalment plan", late: false }));
  const startOfToday = new Date(`${today}T00:00:00+05:45`);

  return (
    <div>
      <PageHeader title={greeting} subtitle={classes.length ? `${classes.length} class${classes.length === 1 ? "" : "es"} today.` : "Front desk overview."} />

      <AttentionStrip items={[
        { show: (stats?.overdueFollowUps ?? 0) > 0, href: "/reception/followups", tone: "red", icon: AlertCircle,
          text: <><b>{stats?.overdueFollowUps}</b> follow-up{stats?.overdueFollowUps === 1 ? " is" : "s are"} overdue</> },
        { show: (stats?.staleNew ?? 0) > 0, href: `${L}?stage=stale`, tone: "amber", icon: Clock3,
          text: <><b>{stats?.staleNew}</b> of your new leads not contacted for 48 hours</> },
      ]} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
        {!stats || !fees ? Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-40 rounded-[22px]" />) : (
          <>
            <KPICard hero title="Collected today" value={npr(fees.collectedToday)} icon={Wallet} href="/reception/fees"
              subtitle={`${fees.paymentsToday} receipt${fees.paymentsToday === 1 ? "" : "s"}`} />
            <KPICard title="Added today" value={stats.todaysLeads} icon={UserPlus} color="blue" href={`${L}?dateFrom=${today}&dateTo=${today}`}
              subtitle={`${stats.totalLeads} leads in total`} />
            <KPICard title="Students owing" value={fees.studentsWithDues} icon={GraduationCap} color="amber" href="/reception/fees"
              subtitle={`${npr(fees.totalOutstanding)} in total`} />
            <KPICard title="Follow-ups today" value={stats.followUpsDueToday} icon={Calendar} color="purple" href="/reception/followups"
              delta={stats.overdueFollowUps > 0 ? { label: `${stats.overdueFollowUps} late`, tone: "down" } : undefined} />
          </>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-5">
        <Panel title="Calls to make" hint="Overdue first. After the call you log how it went." action={{ href: "/reception/followups", label: "All follow-ups" }}>
          {overdueLoading || dueLoading ? <ListSkeleton /> : followUps.length === 0 ? <EmptyLine>Nothing due today</EmptyLine> : (
            <ul className="-my-1">
              {followUps.map((lead) => {
                const days = lead.nextFollowUpAt ? differenceInCalendarDays(startOfToday, new Date(lead.nextFollowUpAt)) : 0;
                return (
                  <li key={lead.id} className="flex items-center gap-3 py-3 border-b last:border-0 border-[#F0F1F6]">
                    <Avatar name={lead.studentName} className={days > 0 ? "bg-rose-100 text-rose-800" : undefined} />
                    <div className="flex-1 min-w-0">
                      <Link href={`/leads/${lead.id}`} className="text-sm font-semibold hover:text-[#4F46E5] flex items-center gap-1.5">
                        <span className="truncate">{lead.studentName}</span>
                        {lead.country && <CountryFlag country={lead.country.name} />}
                      </Link>
                      <p className={cn("text-xs mt-0.5", days > 0 ? "text-rose-700" : "text-[#6B7085]")}>{days > 0 ? `${days} day${days === 1 ? "" : "s"} overdue` : "Due today"}</p>
                    </div>
                    <a href={`tel:${lead.phone}`} onClick={() => setTimeout(() => setCallTarget(lead), 400)}
                      className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-emerald-100 text-emerald-800 text-[13px] font-semibold hover:bg-emerald-200">
                      <Phone size={14} />Call
                    </a>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <Panel title="Added today" hint="Walk-ins and calls entered today" action={{ href: `${L}?dateFrom=${today}&dateTo=${today}`, label: "All leads" }}>
          {newLoading ? <ListSkeleton /> : newToday.length === 0 ? <EmptyLine>No leads added yet today</EmptyLine> : (
            <ul className="-my-1">
              {newToday.map((lead) => (
                <li key={lead.id} className="flex items-center gap-3 py-3 border-b last:border-0 border-[#F0F1F6]">
                  <Avatar name={lead.studentName} />
                  <Link href={`/leads/${lead.id}`} className="flex-1 min-w-0">
                    <p className="text-sm font-semibold truncate flex items-center gap-1.5">
                      <span className="truncate">{lead.studentName}</span>
                      {lead.country && <CountryFlag country={lead.country.name} />}
                    </p>
                    <p className="text-xs text-[#6B7085]">{format(new Date(lead.createdAt), "h:mm a")}</p>
                  </Link>
                  <StatusBadge status={lead.status} />
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-5">
        <Panel title="Payments due" hint={fees ? `${fees.installmentsOverdue} overdue, ${fees.installmentsDueThisWeek} due this week` : undefined} action={{ href: "/reception/fees", label: "Fees and day closing" }}>
          {!fees ? <ListSkeleton /> : dues.length === 0 ? <EmptyLine>All fees are cleared</EmptyLine> : (
            <ul className="-my-1">
              {dues.slice(0, 6).map((d, i) => (
                <li key={`${d.id}-${i}`}>
                  <Link href={`/leads/${d.id}#fees`} className="flex items-center gap-3 py-3 border-b border-[#F0F1F6] hover:bg-[#FAFAFD] -mx-2 px-2 rounded-lg">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold truncate">{d.name}</p>
                      <p className={cn("text-xs", d.late ? "text-rose-700" : "text-[#6B7085]")}>{d.note}</p>
                    </div>
                    <span className="text-sm font-extrabold tabular-nums whitespace-nowrap">{npr(d.amount)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Classes today" hint="How far attendance has got" action={{ href: "/reception/attendance", label: "Attendance" }}>
          {!board ? <ListSkeleton /> : classes.length === 0 ? <EmptyLine>No classes today</EmptyLine> : (
            <ul className="space-y-2.5">
              {classes.map((c) => {
                const done = c.marked >= c.students;
                return (
                  <li key={c.id}>
                    <Link href={`/reception/attendance?shiftId=${c.id}`} className={cn("flex items-center gap-3 rounded-2xl px-4 py-3 transition-colors", done ? "bg-[#F4F5FB] hover:bg-[#ECEEF5]" : "bg-indigo-50 hover:bg-indigo-100")}>
                      <span className={cn("w-2 h-2 rounded-full flex-shrink-0", done ? "bg-emerald-500" : c.marked ? "bg-amber-500" : "bg-[#B0B4C3]")} />
                      <span className="flex-1 min-w-0">
                        <span className="block text-sm font-semibold truncate">{c.name}</span>
                        <span className="block text-xs text-[#6B7085]">{c.startTime} to {c.endTime}</span>
                      </span>
                      <span className={cn("text-xs font-semibold", done ? "text-emerald-700" : "text-[#4B5065]")}>{done ? "All marked" : `${c.marked} of ${c.students} marked`}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      </div>

      <MyTasksWidget />
      <LogCallDialog lead={callTarget} onClose={() => setCallTarget(null)} />
    </div>
  );
}

function ListSkeleton() {
  return <div className="space-y-2">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-12 rounded-xl" />)}</div>;
}
