"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { differenceInCalendarDays } from "date-fns";
import { Users, AlertCircle, FileText, Clock, Phone, MessageCircle, Trophy } from "lucide-react";
import KPICard from "@/components/dashboard/KPICard";
import MyTasksWidget from "@/components/tasks/MyTasksWidget";
import LogCallDialog, { type CallTarget } from "@/components/leads/LogCallDialog";
import StatusBadge from "@/components/leads/StatusBadge";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader, Panel, AttentionStrip, Avatar, EmptyLine, useGreeting } from "@/components/dashboard/Panel";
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
  if (h === null) return "No calls yet";
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} min`;
  if (h < 48) return `${Math.round(h)} hours`;
  return `${Math.round(h / 24)} days`;
}

export default function CounsellorDashboardClient() {
  const greeting = useGreeting();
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
  const callsToday = (stats?.overdueFollowUps ?? 0) + (stats?.followUpsDueToday ?? 0);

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
    <div>
      <PageHeader
        title={greeting}
        subtitle={stats ? (callsToday ? `You have ${callsToday} call${callsToday === 1 ? "" : "s"} to make today.` : "No calls due today.") : " "}
      />

      <AttentionStrip items={[
        { show: (stats?.overdueFollowUps ?? 0) > 0, href: "/counsellor/followups", tone: "red", icon: AlertCircle,
          text: <><b>{stats?.overdueFollowUps}</b> follow-up{stats?.overdueFollowUps === 1 ? " is" : "s are"} overdue</> },
        { show: (stats?.staleNew ?? 0) > 0, href: `${L}?stage=stale`, tone: "amber", icon: Clock,
          text: <><b>{stats?.staleNew}</b> new lead{stats?.staleNew === 1 ? "" : "s"} not called for 48 hours</> },
      ]} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
        {!stats ? Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-40 rounded-[22px]" />) : (
          <>
            <KPICard hero title="Calls today" value={callsToday} icon={Phone} href="/counsellor/followups"
              subtitle={`${stats.overdueFollowUps} overdue, ${stats.followUpsDueToday} due today`} />
            <KPICard title="My leads" value={stats.totalLeads} icon={Users} color="blue" href={L}
              delta={stats.newLeads ? { label: `${stats.newLeads} new`, tone: "up" } : undefined} />
            <KPICard title="Won this month" value={r?.wonThisMonth ?? 0} icon={Trophy} color="green" href={`${L}?stage=won`} />
            <KPICard title="Applications" value={activeApps} icon={FileText} color="teal" href="/counsellor/applications"
              subtitle={apps?.needsAction.length ? `${apps.needsAction.length} need action` : "in progress"} />
          </>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-5">
        <Panel className="lg:col-span-2" title="Calls to make" hint="Overdue first. After a call you log how it went and book the next one."
          action={{ href: "/counsellor/followups", label: "All follow-ups" }}>
          {isLoading ? <div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-14 rounded-xl" />)}</div>
            : calls.length === 0 ? <EmptyLine>Nothing due today</EmptyLine> : (
            <ul className="-my-1">
              {calls.map((c) => {
                const days = differenceInCalendarDays(today, new Date(c.nextFollowUpAt));
                return (
                  <li key={c.id} className="flex items-center gap-3 py-3 border-b last:border-0 border-[#F0F1F6]">
                    <Avatar name={c.studentName} className={days > 0 ? "bg-rose-100 text-rose-800" : undefined} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Link href={`/leads/${c.id}`} className="text-sm font-semibold text-[#14162B] hover:text-[#4F46E5] truncate">{c.studentName}</Link>
                        {c.country && <CountryFlag country={c.country} />}
                        <StatusBadge status={c.status} />
                      </div>
                      <p className={cn("text-xs mt-0.5 truncate", days > 0 ? "text-rose-700" : "text-[#6B7085]")}>
                        {days > 0 ? `${days} day${days === 1 ? "" : "s"} overdue. ` : "Due today. "}
                        {c.lastContactedAt ? `Last spoke ${formatDate(c.lastContactedAt)}` : "Never contacted"}
                      </p>
                    </div>
                    <a href={`tel:${c.phone}`} onClick={() => setTimeout(() => setCallTarget(c), 400)}
                      className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-emerald-100 text-emerald-800 text-[13px] font-semibold hover:bg-emerald-200">
                      <Phone size={14} />Call
                    </a>
                    <button onClick={() => missedCall(c)} aria-label={`WhatsApp ${c.studentName}`} title="WhatsApp: tried calling you"
                      className="w-9 h-9 rounded-xl bg-[#F4F5FB] text-[#4B5065] flex items-center justify-center hover:bg-[#ECEEF5]">
                      <MessageCircle size={15} />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <Panel title="My results" hint="Study abroad, last 90 days">
          {isLoading || !r ? <Skeleton className="h-60" /> : (
            <>
              <WinRing rate={r.winRate} />
              <dl className="mt-4 space-y-3 text-sm">
                <div className="flex justify-between"><dt className="text-[#4B5065]">Decided</dt><dd className="font-bold">{r.decided} lead{r.decided === 1 ? "" : "s"}</dd></div>
                <div className="flex justify-between"><dt className="text-[#4B5065]">New this month</dt><dd className="font-bold">{r.newThisMonth}</dd></div>
                <div className="flex justify-between items-center">
                  <dt className="text-[#4B5065]">Time to first call</dt>
                  <dd className={cn("text-xs font-bold px-2 py-0.5 rounded-full",
                    r.avgHoursToFirstTouch !== null && r.avgHoursToFirstTouch > 24 ? "bg-rose-100 text-rose-800" : "bg-emerald-100 text-emerald-800")}>
                    {hoursLabel(r.avgHoursToFirstTouch)}
                  </dd>
                </div>
              </dl>
              <p className="mt-3 text-xs text-[#8A8FA3]">Aim for a first call within a day. Logging every call keeps this accurate.</p>
            </>
          )}
        </Panel>
      </div>

      <Panel className="mb-5" title="Applications" hint="University applications across your students" action={{ href: "/counsellor/applications", label: "Open applications" }}>
        {isLoading || !apps ? <Skeleton className="h-20" /> : apps.total === 0 ? (
          <div className="rounded-2xl border-[1.5px] border-dashed border-[#C7D2FE] px-4 py-5 text-center">
            <p className="text-sm font-semibold text-[#3730A3]">No applications yet</p>
            <p className="text-xs text-[#6B7085] mt-0.5">Add one from a student&apos;s Applications tab.</p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {APPLICATION_STATUSES.map((s) => (
                <Link key={s.key} href={`/counsellor/applications?status=${s.key}`} className="rounded-2xl bg-[#F4F5FB] p-3.5 hover:bg-[#ECEEF5]">
                  <p className="text-xs text-[#6B7085] truncate">{s.label}</p>
                  <p className="mt-1 text-xl font-extrabold tabular-nums">{apps.byStatus[s.key] ?? 0}</p>
                </Link>
              ))}
            </div>
            {apps.needsAction.length > 0 && (
              <ul className="mt-4">
                {apps.needsAction.map((a) => (
                  <li key={a.id} className="flex items-center gap-3 py-3 border-t border-[#F0F1F6]">
                    <div className="flex-1 min-w-0">
                      <Link href={`/leads/${a.leadDbId}#applications`} className="text-sm font-semibold hover:text-[#4F46E5]">{a.studentName}</Link>
                      <p className="text-xs text-[#6B7085] truncate">{a.universityName}{a.course ? `, ${a.course}` : ""}</p>
                    </div>
                    <span className="text-xs font-semibold text-amber-800 bg-amber-50 px-2.5 py-1 rounded-lg whitespace-nowrap">{a.reason}</span>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </Panel>

      <MyTasksWidget />
      <LogCallDialog lead={callTarget} onClose={() => setCallTarget(null)} />
    </div>
  );
}

function WinRing({ rate }: { rate: number | null }) {
  const C = 2 * Math.PI * 80;
  const pct = rate ?? 0;
  return (
    <div className="relative mx-auto w-40 h-40">
      <svg viewBox="0 0 200 200" className="w-full h-full" role="img" aria-label={rate === null ? "No decided leads yet" : `Win rate ${rate} percent`}>
        <g transform="rotate(-90 100 100)" fill="none" strokeWidth="16" strokeLinecap="round">
          <circle cx="100" cy="100" r="80" stroke="#ECEEF5" />
          {pct > 0 && <circle cx="100" cy="100" r="80" stroke="#4F46E5" strokeDasharray={`${(pct / 100) * C} ${C}`} />}
        </g>
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-3xl font-extrabold tracking-tight">{rate === null ? "None" : `${rate}%`}</span>
        <span className="text-xs text-[#6B7085]">win rate</span>
      </div>
    </div>
  );
}
