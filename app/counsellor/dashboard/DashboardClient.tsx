"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { differenceInCalendarDays } from "date-fns";
import {
  Calendar, Users, AlertCircle, FileText, UserPlus, Clock, PhoneCall, Phone, MessageCircle, Trophy, Timer, Target, ArrowRight,
} from "lucide-react";
import KPICard from "@/components/dashboard/KPICard";
import MyTasksWidget from "@/components/tasks/MyTasksWidget";
import LogCallDialog, { type CallTarget } from "@/components/leads/LogCallDialog";
import StatusBadge from "@/components/leads/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn, formatDate } from "@/lib/utils";
import CountryFlag from "@/components/ui/CountryFlag";
import { APPLICATION_STATUSES } from "@/lib/applications";
import { MESSAGE_TEMPLATES, whatsappLink } from "@/lib/messageTemplates";

type Call = {
  id: string; leadId: string; studentName: string; phone: string; status: string; leadType: string;
  nextFollowUpAt: string; lastContactedAt: string | null; country: string | null;
};
type NeedsAction = { id: string; status: string; universityName: string; course: string | null; leadDbId: string; studentName: string; reason: string };
type CounsellorDash = {
  results: { newThisMonth: number; wonThisMonth: number; winRate: number | null; decided: number; avgHoursToFirstTouch: number | null };
  calls: Call[];
  applications: { total: number; byStatus: Record<string, number>; needsAction: NeedsAction[] };
};

const L = "/counsellor/leads";

function hoursLabel(h: number | null) {
  if (h === null) return "—";
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} min`;
  if (h < 48) return `${Math.round(h)} h`;
  return `${Math.round(h / 24)} days`;
}

export default function CounsellorDashboardClient() {
  const [callTarget, setCallTarget] = useState<CallTarget | null>(null);

  const { data: stats } = useQuery({
    queryKey: ["dashboard-stats"],
    queryFn: () => fetch("/api/dashboard/stats").then((r) => r.json()),
    staleTime: 30_000,
  });
  const { data, isLoading } = useQuery<CounsellorDash>({
    queryKey: ["counsellor-dashboard"],
    queryFn: () => fetch("/api/dashboard/counsellor").then((r) => r.json()),
    staleTime: 30_000,
  });
  const { data: me } = useQuery({ queryKey: ["me"], queryFn: () => fetch("/api/auth/me").then((r) => r.json()), staleTime: 5 * 60_000 });

  const today = new Date();
  const calls = data?.calls ?? [];
  const r = data?.results;
  const apps = data?.applications;
  const activeApps = apps ? apps.total - (apps.byStatus.REJECTED ?? 0) - (apps.byStatus.WITHDRAWN ?? 0) : 0;

  function missedCall(c: Call) {
    const t = MESSAGE_TEMPLATES.find((m) => m.key === "missed_call")!;
    const text = t.build({
      studentName: c.studentName, staffName: me?.user?.name ?? "Global Gate", leadType: c.leadType,
      programme: c.country ? `study in ${c.country}` : "studying abroad",
    });
    window.open(whatsappLink(c.phone, text), "_blank", "noopener,noreferrer");
    fetch(`/api/leads/${c.id}/message`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ template: "missed_call" }) }).catch(() => {});
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">My Dashboard</h1>
        <Link href="/leads/new"><Button><UserPlus size={16} className="mr-1" />Add Lead</Button></Link>
      </div>

      {/* Alerts */}
      {stats && (stats.overdueFollowUps > 0 || stats.staleNew > 0) && (
        <div className="flex flex-col sm:flex-row gap-2">
          {stats.overdueFollowUps > 0 && (
            <Link href={`${L}?stage=overdue`} className="flex-1 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700 hover:bg-red-100">
              <AlertCircle size={16} /><span><b>{stats.overdueFollowUps}</b> overdue follow-up{stats.overdueFollowUps > 1 ? "s" : ""}</span><ArrowRight size={14} className="ml-auto" />
            </Link>
          )}
          {stats.staleNew > 0 && (
            <Link href={`${L}?stage=stale`} className="flex-1 flex items-center gap-2 rounded-xl border border-orange-200 bg-orange-50 px-4 py-2.5 text-sm text-orange-700 hover:bg-orange-100">
              <Clock size={16} /><span><b>{stats.staleNew}</b> new lead{stats.staleNew > 1 ? "s" : ""} not contacted for 48h+</span><ArrowRight size={14} className="ml-auto" />
            </Link>
          )}
        </div>
      )}

      {/* KPIs — each opens the matching list */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {!stats ? (
          Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-xl" />)
        ) : (
          <>
            <KPICard title="My Leads" value={stats.totalLeads} icon={Users} color="blue" href={L} />
            <KPICard title="New" value={stats.newLeads} icon={UserPlus} color="purple" href={`${L}?stage=new`} />
            <KPICard title="Due Today" value={stats.followUpsDueToday} icon={Calendar} color="amber" href={`${L}?stage=due_today`} />
            <KPICard title="Overdue" value={stats.overdueFollowUps} icon={AlertCircle} color="red" href={`${L}?stage=overdue`} />
            <KPICard title="Applications" value={activeApps} icon={FileText} color="teal" href="/counsellor/applications" />
            <KPICard title="Won this month" value={r?.wonThisMonth ?? 0} icon={Trophy} color="green" href={`${L}?stage=won`} />
          </>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Calls to make */}
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <CardTitle className="text-base">
              Calls to make{calls.length > 0 && <span className="ml-2 text-xs font-medium text-gray-400">{calls.length >= 15 ? "15+" : calls.length}</span>}
            </CardTitle>
            <Link href="/counsellor/followups" className="text-xs text-blue-600 hover:underline">All follow-ups</Link>
          </CardHeader>
          <CardContent className="p-0">
            {isLoading ? (
              <div className="p-4 space-y-2">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div>
            ) : calls.length === 0 ? (
              <p className="text-sm text-gray-400 py-10 text-center">Nothing due today 🎉</p>
            ) : (
              <ul className="divide-y divide-gray-50">
                {calls.map((c) => {
                  const days = differenceInCalendarDays(today, new Date(c.nextFollowUpAt));
                  return (
                    <li key={c.id} className="flex items-center gap-3 px-4 py-2.5">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Link href={`/leads/${c.id}`} className="text-sm font-medium text-gray-900 hover:text-blue-700 truncate">{c.studentName}</Link>
                          {c.country && <CountryFlag country={c.country} />}
                          <StatusBadge status={c.status} />
                        </div>
                        <p className="text-xs text-gray-500 truncate">
                          {c.phone}
                          {" · "}{c.lastContactedAt ? `last contact ${formatDate(c.lastContactedAt)}` : "never contacted"}
                        </p>
                      </div>
                      <span className={cn("text-xs font-semibold whitespace-nowrap", days > 0 ? "text-red-600" : "text-amber-600")}>
                        {days > 0 ? `${days}d overdue` : "Today"}
                      </span>
                      <a href={`tel:${c.phone}`} title={`Call ${c.phone}`} className="p-1.5 rounded-lg text-green-600 hover:bg-green-50"><Phone size={14} /></a>
                      <button onClick={() => missedCall(c)} title="WhatsApp: tried calling you" className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50"><MessageCircle size={14} /></button>
                      <button
                        onClick={() => setCallTarget(c)}
                        className="flex items-center gap-1 text-xs font-medium text-green-700 bg-green-50 hover:bg-green-100 px-2 py-1 rounded-lg"
                      >
                        <PhoneCall size={12} />Log
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* My results */}
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-base">My results</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {isLoading || !r ? <Skeleton className="h-36" /> : (
              <>
                <ResultRow icon={Trophy} label="Won this month" value={String(r.wonThisMonth)} cls="text-emerald-600" />
                <ResultRow icon={UserPlus} label="New leads this month" value={String(r.newThisMonth)} />
                <ResultRow
                  icon={Target}
                  label="Win rate (study abroad, 90 days)"
                  value={r.winRate === null ? "—" : `${r.winRate}%`}
                  hint={r.decided ? `of ${r.decided} decided` : "no decided leads yet"}
                />
                <ResultRow
                  icon={Timer}
                  label="Avg. time to first contact"
                  value={hoursLabel(r.avgHoursToFirstTouch)}
                  cls={r.avgHoursToFirstTouch !== null && r.avgHoursToFirstTouch > 24 ? "text-red-600" : undefined}
                  hint="aim for under 24 h"
                />
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Applications */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <CardTitle className="text-base">Applications</CardTitle>
          <Link href="/counsellor/applications" className="text-xs text-blue-600 hover:underline">All applications</Link>
        </CardHeader>
        <CardContent className="space-y-3">
          {isLoading || !apps ? <Skeleton className="h-20" /> : apps.total === 0 ? (
            <p className="text-sm text-gray-400 py-4 text-center">No university applications yet. Add them from a lead&apos;s Applications tab.</p>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                {APPLICATION_STATUSES.filter((s) => apps.byStatus[s.key]).map((s) => (
                  <Link key={s.key} href={`/counsellor/applications?status=${s.key}`} className={cn("text-xs font-medium px-2.5 py-1 rounded-full hover:opacity-80", s.cls)}>
                    {s.label} · {apps.byStatus[s.key]}
                  </Link>
                ))}
              </div>
              {apps.needsAction.length > 0 && (
                <ul className="divide-y divide-gray-100 border-t border-gray-100">
                  {apps.needsAction.map((a) => (
                    <li key={a.id} className="flex items-center gap-3 py-2">
                      <div className="flex-1 min-w-0">
                        <Link href={`/leads/${a.leadDbId}#applications`} className="text-sm font-medium text-gray-900 hover:text-blue-700">{a.studentName}</Link>
                        <p className="text-xs text-gray-500 truncate">{a.universityName}{a.course ? ` · ${a.course}` : ""}</p>
                      </div>
                      <span className="text-xs font-medium text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full whitespace-nowrap">{a.reason}</span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <MyTasksWidget />

      <LogCallDialog lead={callTarget} onClose={() => setCallTarget(null)} />
    </div>
  );
}

function ResultRow({ icon: Icon, label, value, hint, cls }: { icon: React.ElementType; label: string; value: string; hint?: string; cls?: string }) {
  return (
    <div className="flex items-center gap-3">
      <div className="w-8 h-8 rounded-lg bg-gray-100 text-gray-500 flex items-center justify-center flex-shrink-0"><Icon size={15} /></div>
      <div className="flex-1 min-w-0">
        <p className="text-xs text-gray-500">{label}</p>
        {hint && <p className="text-[10px] text-gray-400">{hint}</p>}
      </div>
      <p className={cn("text-lg font-bold tabular-nums", cls ?? "text-gray-900")}>{value}</p>
    </div>
  );
}
