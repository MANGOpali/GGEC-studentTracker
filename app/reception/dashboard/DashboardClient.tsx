"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { format, startOfDay, differenceInCalendarDays } from "date-fns";
import {
  UserPlus, BookOpen, Users, ClipboardList, Calendar, AlertCircle, Phone, PhoneCall, Wallet, ChevronRight, Clock3,
} from "lucide-react";
import { useState } from "react";
import LogCallDialog, { type CallTarget } from "@/components/leads/LogCallDialog";
import KPICard from "@/components/dashboard/KPICard";
import StatusBadge from "@/components/leads/StatusBadge";
import MyTasksWidget from "@/components/tasks/MyTasksWidget";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn, formatDate } from "@/lib/utils";
import CountryFlag from "@/components/ui/CountryFlag";

interface Lead {
  id: string;
  leadId: string;
  studentName: string;
  phone: string;
  status: string;
  createdAt: string;
  nextFollowUpAt: string | null;
  country: { name: string } | null;
}

interface FeesSummary {
  collectedToday: number;
  paymentsToday: number;
  studentsWithDues: number;
  totalOutstanding: number;
  topDues: { id: string; leadId: string; studentName: string; phone: string; balance: number }[];
  installmentsOverdue: number;
  installmentsDueThisWeek: number;
  dueInstallments: { leadDbId: string; studentName: string; phone: string; dueDate: string; remaining: number; overdue: boolean }[];
}

const L = "/reception/leads";

const quickLinks = [
  { href: "/leads/new",            label: "Add Lead",   icon: UserPlus,      bg: "bg-blue-50 hover:bg-blue-100",       text: "text-blue-700",    border: "border-blue-200" },
  { href: L,                       label: "My Leads",   icon: BookOpen,      bg: "bg-gray-50 hover:bg-gray-100",       text: "text-gray-700",    border: "border-gray-200" },
  { href: "/reception/students",   label: "Students",   icon: Users,         bg: "bg-emerald-50 hover:bg-emerald-100", text: "text-emerald-700", border: "border-emerald-200" },
  { href: "/reception/attendance", label: "Attendance", icon: ClipboardList, bg: "bg-violet-50 hover:bg-violet-100",   text: "text-violet-700",  border: "border-violet-200" },
];

const npr = (n: number) => `NPR ${Math.round(n).toLocaleString()}`;

function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return "Good Morning";
  if (h < 17) return "Good Afternoon";
  return "Good Evening";
}

const fetchJson = (url: string) => fetch(url).then((r) => r.json());

function LeadRow({ lead, right }: { lead: Lead; right: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 px-4 py-3 hover:bg-gray-50 transition-colors">
      <a
        href={`tel:${lead.phone}`}
        title={`Call ${lead.phone}`}
        className="w-8 h-8 rounded-full bg-green-50 text-green-600 flex items-center justify-center flex-shrink-0 hover:bg-green-100"
      >
        <Phone size={14} />
      </a>
      <Link href={`/leads/${lead.id}`} className="flex-1 min-w-0">
        <p className="text-sm font-medium text-gray-900 truncate flex items-center gap-1.5">
          <span className="truncate">{lead.studentName}</span>
          {lead.country && <CountryFlag country={lead.country.name} />}
        </p>
        <p className="text-xs text-gray-400 truncate">{lead.phone}</p>
      </Link>
      <div className="text-right flex-shrink-0">{right}</div>
    </div>
  );
}

function ListSkeleton() {
  return (
    <div className="space-y-2 p-4">
      {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-12 rounded-lg" />)}
    </div>
  );
}

export default function ReceptionDashboardClient() {
  const [callTarget, setCallTarget] = useState<CallTarget | null>(null);
  const today = format(new Date(), "yyyy-MM-dd");
  const todayStart = startOfDay(new Date());

  const { data: stats } = useQuery({
    queryKey: ["dashboard-stats"],
    queryFn: () => fetchJson("/api/dashboard/stats"),
    staleTime: 30_000,
  });

  const { data: overdueData, isLoading: overdueLoading } = useQuery({
    queryKey: ["leads", "reception-overdue"],
    queryFn: () => fetchJson("/api/leads?stage=overdue&pageSize=5"),
    staleTime: 30_000,
  });
  const { data: dueData, isLoading: dueLoading } = useQuery({
    queryKey: ["leads", "reception-due-today"],
    queryFn: () => fetchJson("/api/leads?stage=due_today&pageSize=8"),
    staleTime: 30_000,
  });
  const { data: newData, isLoading: newLoading } = useQuery({
    queryKey: ["leads", "reception-new-today", today],
    queryFn: () => fetchJson(`/api/leads?dateFrom=${today}&dateTo=${today}&pageSize=8`),
    staleTime: 30_000,
  });
  const { data: fees } = useQuery<FeesSummary>({
    queryKey: ["fees-summary"],
    queryFn: () => fetchJson("/api/dashboard/fees-summary"),
    staleTime: 60_000,
  });

  const followUps: Lead[] = [...(overdueData?.data ?? []), ...(dueData?.data ?? [])];
  const followUpTotal = (overdueData?.total ?? 0) + (dueData?.total ?? 0);
  const newToday: Lead[] = newData?.data ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">{getGreeting()}! 👋</h1>
        <p className="text-sm text-gray-500 mt-0.5">Here&apos;s your activity at a glance.</p>
      </div>

      {/* KPI Cards — each opens the matching list */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {!stats ? (
          Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-2xl" />)
        ) : (
          <>
            <KPICard title="Leads Created Today" value={stats.todaysLeads}       icon={UserPlus}    color="blue"   href={`${L}?dateFrom=${today}&dateTo=${today}`} />
            <KPICard title="My Total Leads"      value={stats.totalLeads}        icon={BookOpen}    color="purple" href={L} />
            <KPICard title="Follow-ups Today"    value={stats.followUpsDueToday} icon={Calendar}    color="amber"  href={`${L}?stage=due_today`} />
            <KPICard title="Overdue"             value={stats.overdueFollowUps}  icon={AlertCircle} color="red"    href={`${L}?stage=overdue`} />
          </>
        )}
      </div>

      {stats?.staleNew > 0 && (
        <Link href={`${L}?stage=stale`} className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 hover:bg-amber-100 transition-colors">
          <Clock3 size={18} className="text-amber-600 flex-shrink-0" />
          <span className="text-sm text-amber-800"><b>{stats.staleNew}</b> of your new leads haven&apos;t been contacted for 48h+</span>
          <ChevronRight size={16} className="ml-auto text-amber-400" />
        </Link>
      )}

      {/* Quick Links */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {quickLinks.map(({ href, label, icon: Icon, bg, text, border }) => (
          <Link key={href} href={href}>
            <div className={`rounded-xl border ${border} ${bg} p-4 flex flex-col items-center gap-2 cursor-pointer transition-colors`}>
              <Icon size={22} className={text} />
              <span className={`text-sm font-medium ${text}`}>{label}</span>
            </div>
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Follow-ups to call */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <CardTitle className="text-base">
              Calls to make
              {followUpTotal > 0 && <span className="ml-2 text-xs font-medium text-gray-400">{followUpTotal}</span>}
            </CardTitle>
            <Link href="/reception/followups" className="text-xs text-blue-600 hover:underline">All follow-ups</Link>
          </CardHeader>
          <CardContent className="p-0">
            {overdueLoading || dueLoading ? (
              <ListSkeleton />
            ) : followUps.length === 0 ? (
              <p className="text-sm text-gray-400 py-8 text-center">Nothing due today 🎉</p>
            ) : (
              <div className="divide-y divide-gray-50">
                {followUps.map((lead) => {
                  const days = lead.nextFollowUpAt ? differenceInCalendarDays(todayStart, new Date(lead.nextFollowUpAt)) : 0;
                  return (
                    <LeadRow
                      key={lead.id}
                      lead={lead}
                      right={
                        <div className="flex items-center gap-2">
                          <span className={cn("text-xs font-semibold", days > 0 ? "text-red-600" : "text-amber-600")}>
                            {days > 0 ? `${days}d overdue` : "Today"}
                          </span>
                          <button
                            onClick={() => setCallTarget(lead)}
                            className="flex items-center gap-1 text-xs font-medium text-green-700 bg-green-50 hover:bg-green-100 px-2 py-1 rounded-lg"
                          >
                            <PhoneCall size={12} />Log
                          </button>
                        </div>
                      }
                    />
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* New today */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <CardTitle className="text-base">Added today</CardTitle>
            <Link href={`${L}?dateFrom=${today}&dateTo=${today}`} className="text-xs text-blue-600 hover:underline">View all</Link>
          </CardHeader>
          <CardContent className="p-0">
            {newLoading ? (
              <ListSkeleton />
            ) : newToday.length === 0 ? (
              <p className="text-sm text-gray-400 py-8 text-center">No leads added yet today</p>
            ) : (
              <div className="divide-y divide-gray-50">
                {newToday.map((lead) => (
                  <LeadRow
                    key={lead.id}
                    lead={lead}
                    right={<><StatusBadge status={lead.status} /><p className="text-[10px] text-gray-400 mt-1">{format(new Date(lead.createdAt), "h:mm a")}</p></>}
                  />
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Fees */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <CardTitle className="text-base flex items-center gap-2"><Wallet size={16} className="text-emerald-600" />Fees</CardTitle>
          <Link href="/reception/fees" className="text-xs text-blue-600 hover:underline">All fees &amp; day closing</Link>
        </CardHeader>
        <CardContent>
          {!fees ? (
            <Skeleton className="h-24" />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="rounded-xl bg-emerald-50 border border-emerald-100 p-4">
                <p className="text-xs text-emerald-700 font-medium">Collected today</p>
                <p className="text-xl font-bold text-emerald-700 mt-1">{npr(fees.collectedToday)}</p>
                <p className="text-xs text-emerald-600/70 mt-0.5">{fees.paymentsToday} payment{fees.paymentsToday === 1 ? "" : "s"}</p>
              </div>
              <div className="rounded-xl bg-red-50 border border-red-100 p-4">
                <p className="text-xs text-red-700 font-medium">Outstanding</p>
                <p className="text-xl font-bold text-red-700 mt-1">{npr(fees.totalOutstanding)}</p>
                <p className="text-xs text-red-600/70 mt-0.5">{fees.studentsWithDues} student{fees.studentsWithDues === 1 ? "" : "s"} with dues</p>
              </div>
              {fees.dueInstallments.length > 0 ? (
                <div className="rounded-xl border border-gray-100">
                  <p className="text-xs text-gray-500 font-medium px-4 pt-3 pb-1">
                    Instalments due
                    {fees.installmentsOverdue > 0 && <span className="ml-1 text-red-600">· {fees.installmentsOverdue} overdue</span>}
                    {fees.installmentsDueThisWeek > 0 && <span className="ml-1 text-amber-600">· {fees.installmentsDueThisWeek} this week</span>}
                  </p>
                  {fees.dueInstallments.map((d, i) => (
                    <Link key={`${d.leadDbId}-${i}`} href={`/leads/${d.leadDbId}#fees`} className="flex items-center justify-between gap-2 px-4 py-1.5 text-xs hover:bg-gray-50">
                      <span className="text-gray-700 truncate">{d.studentName}</span>
                      <span className="flex items-center gap-2 flex-shrink-0">
                        <span className={d.overdue ? "text-red-600 font-medium" : "text-amber-600"}>{formatDate(d.dueDate)}</span>
                        <span className="text-gray-800 font-semibold">{npr(d.remaining)}</span>
                        <ChevronRight size={12} className="text-gray-300" />
                      </span>
                    </Link>
                  ))}
                </div>
              ) : (
                <div className="rounded-xl border border-gray-100">
                  <p className="text-xs text-gray-500 font-medium px-4 pt-3 pb-1">Highest dues</p>
                  {fees.topDues.length === 0 ? (
                    <p className="text-xs text-gray-400 px-4 pb-3">All fees cleared</p>
                  ) : (
                    fees.topDues.map((d) => (
                      <Link key={d.id} href={`/leads/${d.id}#fees`} className="flex items-center justify-between px-4 py-1.5 text-xs hover:bg-gray-50">
                        <span className="text-gray-700 truncate">{d.studentName}</span>
                        <span className="flex items-center gap-1 text-red-600 font-semibold flex-shrink-0">
                          {npr(d.balance)}<ChevronRight size={12} className="text-gray-300" />
                        </span>
                      </Link>
                    ))
                  )}
                  <p className="text-[11px] text-gray-400 px-4 pb-3 pt-1">Add instalment plans on a student&apos;s Fees tab to see due dates here.</p>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <MyTasksWidget />

      <LogCallDialog lead={callTarget} onClose={() => setCallTarget(null)} />

    </div>
  );
}
