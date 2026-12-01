"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { Users, UserPlus, Calendar, Award, AlertTriangle, UserX, Clock3, BookOpen, CalendarCheck } from "lucide-react";
import KPICard from "@/components/dashboard/KPICard";
import MyTasksWidget from "@/components/tasks/MyTasksWidget";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader, Panel, AttentionStrip, EmptyLine, useGreeting } from "@/components/dashboard/Panel";
import CountryFlag from "@/components/ui/CountryFlag";
import { cn } from "@/lib/utils";

const fetchJson = (u: string) => fetch(u).then((r) => r.json());
const L = "/admin/leads";

interface PipelineStep { label: string; statuses: string[]; count: number }
interface TeamRow { id: string; name: string; active: number; overdue: number; dueToday: number; wonThisMonth: number }
interface Month { month: string; label: string; created: number; won: number }

/** A round axis top so bars use the height well. */
function niceMax(n: number) {
  if (n <= 5) return 5;
  const p = Math.pow(10, Math.floor(Math.log10(n)));
  return Math.ceil(n / p) * p;
}

export default function AdminDashboardClient() {
  const greeting = useGreeting();
  const { data: stats } = useQuery({ queryKey: ["dashboard-stats"], queryFn: () => fetchJson("/api/dashboard/stats"), staleTime: 30_000 });
  const { data: adminData } = useQuery({ queryKey: ["dashboard-admin"], queryFn: () => fetchJson("/api/dashboard/admin"), staleTime: 30_000 });
  const { data: sourcesData } = useQuery({ queryKey: ["reports-sources"], queryFn: () => fetchJson("/api/reports/sources"), staleTime: 60_000 });
  const { data: countriesData } = useQuery({ queryKey: ["reports-countries"], queryFn: () => fetchJson("/api/reports/countries"), staleTime: 60_000 });

  const pipeline: PipelineStep[] = adminData?.pipeline ?? [];
  const team: TeamRow[] = adminData?.team ?? [];
  const months: Month[] = adminData?.months ?? [];
  const unassigned: number = adminData?.unassigned ?? 0;
  const sources: { sourceName: string; total: number }[] = (sourcesData?.stats ?? []).slice(0, 6);
  const countries: { countryId: string; countryName: string; total: number }[] = (countriesData?.stats ?? []).filter((c: { total: number }) => c.total > 0);

  return (
    <div>
      <PageHeader title={greeting} subtitle="Here's what needs you today." />

      <AttentionStrip items={[
        { show: (stats?.overdueFollowUps ?? 0) > 0, href: `${L}?stage=overdue`, tone: "red", icon: AlertTriangle,
          text: <><b>{stats?.overdueFollowUps}</b> overdue follow-up{stats?.overdueFollowUps === 1 ? "" : "s"}</> },
        { show: (stats?.staleNew ?? 0) > 0, href: `${L}?stage=stale`, tone: "amber", icon: Clock3,
          text: <><b>{stats?.staleNew}</b> new lead{stats?.staleNew === 1 ? "" : "s"} not contacted for 48 hours</> },
        { show: unassigned > 0, href: `${L}?unassigned=1`, tone: "indigo", icon: UserX,
          text: <><b>{unassigned}</b> study-abroad lead{unassigned === 1 ? "" : "s"} without a counsellor</> },
      ]} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
        {!stats ? Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-40 rounded-[22px]" />) : (
          <>
            <KPICard hero title="All leads" value={stats.totalLeads} icon={Users} href={L}
              subtitle={`${stats.todaysLeads} added today`} />
            <KPICard title="New, not contacted" value={stats.newLeads} icon={UserPlus} color="purple" href={`${L}?stage=new`} />
            <KPICard title="Follow-ups today" value={stats.followUpsDueToday} icon={Calendar} color="amber" href={`${L}?stage=due_today`}
              delta={stats.overdueFollowUps > 0 ? { label: `${stats.overdueFollowUps} late`, tone: "down" } : undefined} />
            <KPICard title="Enrolled" value={stats.enrolled} icon={Award} color="green" href={`${L}?status=ENROLLED`}
              subtitle={`${stats.visaProcess} in visa process`} />
          </>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-5">
        <Panel className="lg:col-span-2" title="Leads by month" hint="New enquiries, and leads that reached enrolled or visa granted">
          {!adminData ? <Skeleton className="h-56" /> : <MonthChart months={months} />}
        </Panel>

        <Panel title="Study-abroad pipeline" hint="Where open leads are right now">
          {!adminData ? <Skeleton className="h-56" /> : (
            <div className="space-y-2.5">
              {pipeline.map((step) => {
                const max = Math.max(1, ...pipeline.map((p) => p.count));
                return (
                  <Link key={step.label} href={`${L}?leadType=STUDY_ABROAD&status=${step.statuses.join(",")}`} className="group grid grid-cols-[6.5rem_minmax(0,1fr)_2.5rem] items-center gap-3">
                    <span className="text-[13px] text-[#4B5065] truncate group-hover:text-[#14162B]">{step.label}</span>
                    <span className="h-3 rounded-full bg-[#F1F2F8] overflow-hidden">
                      <span className="block h-full rounded-full bg-[#4F46E5] group-hover:bg-[#4338CA]" style={{ width: `${step.count ? Math.max(4, (step.count / max) * 100) : 0}%` }} />
                    </span>
                    <span className="text-sm font-bold text-right tabular-nums">{step.count}</span>
                  </Link>
                );
              })}
            </div>
          )}
        </Panel>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-5">
        <Panel title="Study destinations" hint="Study-abroad leads by country" action={{ href: "/admin/reports", label: "Reports" }}>
          {!countriesData ? <Skeleton className="h-52" /> : countries.length === 0 ? <EmptyLine>No countries set on leads yet</EmptyLine> : <Destinations countries={countries} />}
        </Panel>

        <Panel title="Counsellor workload" hint="Open leads and follow-ups per counsellor" bodyClassName="-mx-2 overflow-x-auto">
          {!adminData ? <Skeleton className="h-48 mx-2" /> : team.length === 0 ? <EmptyLine>No active counsellors</EmptyLine> : (
            <table className="w-full text-sm min-w-[420px]">
              <thead>
                <tr className="text-xs text-[#8A8FA3]">
                  <th className="text-left font-semibold px-2 pb-2">Counsellor</th>
                  <th className="text-right font-semibold px-2 pb-2">Open</th>
                  <th className="text-right font-semibold px-2 pb-2">Today</th>
                  <th className="text-right font-semibold px-2 pb-2">Late</th>
                  <th className="text-right font-semibold px-2 pb-2">Won this month</th>
                </tr>
              </thead>
              <tbody>
                {team.map((c) => (
                  <tr key={c.id} className="border-t border-[#F0F1F6]">
                    <td className="px-2 py-3"><Link href={`${L}?counsellorId=${c.id}`} className="font-semibold text-[#14162B] hover:text-[#4F46E5]">{c.name}</Link></td>
                    <td className="px-2 py-3 text-right tabular-nums">{c.active}</td>
                    <td className="px-2 py-3 text-right tabular-nums">
                      <Link href={`${L}?counsellorId=${c.id}&stage=due_today`} className={c.dueToday ? "font-semibold text-amber-700 hover:underline" : "text-[#B0B4C3]"}>{c.dueToday}</Link>
                    </td>
                    <td className="px-2 py-3 text-right tabular-nums">
                      <Link href={`${L}?counsellorId=${c.id}&stage=overdue`} className={c.overdue ? "font-semibold text-rose-700 hover:underline" : "text-[#B0B4C3]"}>{c.overdue}</Link>
                    </td>
                    <td className="px-2 py-3 text-right tabular-nums font-bold text-emerald-700">{c.wonThisMonth}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-5">
        <Panel title="Classes and bookings" hint="IELTS, PTE and test-date leads" action={{ href: "/admin/students", label: "Students" }}>
          {!stats ? <Skeleton className="h-28" /> : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                { label: "IELTS", value: stats.ieltsLeads, sub: `${stats.ieltsInClass} in class`, href: "/admin/students?leadType=IELTS_CLASS", icon: BookOpen },
                { label: "PTE", value: stats.pteLeads, sub: `${stats.pteInClass} in class`, href: "/admin/students?leadType=PTE_CLASS", icon: BookOpen },
                { label: "Test bookings", value: stats.dateBookingLeads, sub: `${stats.bookingsConfirmed} confirmed`, href: "/admin/students?leadType=DATE_BOOKING", icon: CalendarCheck },
              ].map((t) => (
                <Link key={t.label} href={t.href} className="rounded-2xl bg-[#F4F5FB] p-4 hover:bg-[#ECEEF5] transition-colors">
                  <p className="text-xs text-[#6B7085] flex items-center gap-1.5"><t.icon size={13} />{t.label}</p>
                  <p className="mt-1 text-2xl font-extrabold tabular-nums">{t.value}</p>
                  <p className="text-xs text-[#6B7085]">{t.sub}</p>
                </Link>
              ))}
            </div>
          )}
        </Panel>

        <Panel title="Where leads come from" hint="All lead types, by source">
          {!sourcesData ? <Skeleton className="h-28" /> : sources.length === 0 ? <EmptyLine>No sources yet</EmptyLine> : (
            <div className="space-y-2.5">
              {sources.map((s) => {
                const max = Math.max(1, ...sources.map((x) => x.total));
                return (
                  <div key={s.sourceName} className="grid grid-cols-[7rem_minmax(0,1fr)_2.5rem] items-center gap-3">
                    <span className="text-[13px] text-[#4B5065] truncate">{s.sourceName}</span>
                    <span className="h-3 rounded-full bg-[#F1F2F8] overflow-hidden"><span className="block h-full rounded-full bg-[#38BDF8]" style={{ width: `${Math.max(4, (s.total / max) * 100)}%` }} /></span>
                    <span className="text-sm font-bold text-right tabular-nums">{s.total}</span>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>
      </div>

      <MyTasksWidget />
    </div>
  );
}

function MonthChart({ months }: { months: Month[] }) {
  const top = niceMax(Math.max(1, ...months.map((m) => m.created)));
  const H = 200;
  return (
    <div>
      <div className="flex gap-4 mb-3 text-[13px] text-[#4B5065]">
        <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#D9DCE8]" />New leads</span>
        <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#4F46E5]" />Won</span>
      </div>
      <div className="grid grid-cols-[2.25rem_minmax(0,1fr)] gap-2">
        <div className="flex flex-col justify-between text-xs text-[#8A8FA3] text-right" style={{ height: H }}>
          {[top, Math.round(top * 2 / 3), Math.round(top / 3), 0].map((v) => <span key={v} className="leading-none">{v}</span>)}
        </div>
        <div className="grid grid-cols-6 items-end border-b border-[#ECEEF5]" style={{ height: H }}>
          {months.map((m, i) => (
            <div key={m.month} className="group relative flex justify-center items-end gap-1.5 h-full">
              <span className="w-3.5 sm:w-4 rounded-t-lg rounded-b-sm bg-[#D9DCE8] group-hover:bg-[#C7CBDB]" style={{ height: `${(m.created / top) * 100}%` }} />
              <span className="w-3.5 sm:w-4 rounded-t-lg rounded-b-sm bg-[#4F46E5]" style={{ height: `${(m.won / top) * 100}%` }} />
              <div className={cn(
                "pointer-events-none absolute bottom-[calc(100%-2rem)] z-10 hidden group-hover:block rounded-xl bg-[#14162B] px-3 py-2 text-xs text-white whitespace-nowrap shadow-lg",
                i > 3 ? "right-1/2" : "left-1/2",
              )}>
                <p className="font-bold mb-0.5">{m.label}</p>
                <p className="text-[#C7C9DA]">{m.created} new leads</p>
                <p className="text-[#C7C9F5]">{m.won} won</p>
              </div>
            </div>
          ))}
        </div>
        <span />
        <div className="grid grid-cols-6 text-xs text-[#8A8FA3] text-center">
          {months.map((m) => <span key={m.month}>{m.label}</span>)}
        </div>
      </div>
    </div>
  );
}

function Destinations({ countries }: { countries: { countryId: string; countryName: string; total: number }[] }) {
  const top = countries.slice(0, 5);
  const max = top[0]?.total ?? 1;
  const total = countries.reduce((s, c) => s + c.total, 0);
  const SHADES = ["bg-[#4F46E5] text-white", "bg-[#818CF8] text-white", "bg-[#A5B4FC] text-[#1E1B4B]", "bg-[#C7D2FE] text-[#1E1B4B]", "bg-[#E0E7FF] text-[#1E1B4B]"];
  const size = (n: number, big: number) => Math.max(40, Math.round(big * Math.sqrt(n / max)));
  return (
    <div className="flex flex-wrap items-center gap-6">
      <div className="flex items-center gap-2" aria-hidden="true">
        {top[0] && <span className={cn("rounded-full flex items-center justify-center font-extrabold text-2xl", SHADES[0])} style={{ width: size(top[0].total, 140), height: size(top[0].total, 140) }}>{top[0].total}</span>}
        <div className="grid grid-cols-2 gap-2">
          {top.slice(1).map((c, i) => (
            <span key={c.countryName} className={cn("rounded-full flex items-center justify-center font-bold text-sm ring-4 ring-white", SHADES[i + 1])} style={{ width: size(c.total, 70), height: size(c.total, 70) }}>{c.total}</span>
          ))}
        </div>
      </div>
      <ul className="flex-1 min-w-[12rem] space-y-3">
        {top.map((c, i) => (
          <li key={c.countryName}>
            <Link href={`/admin/leads?countryId=${c.countryId}`} className="flex items-center gap-2 text-sm hover:text-[#4F46E5]">
              <CountryFlag country={c.countryName} tag={false} />
              <span className="flex-1 font-semibold truncate">{c.countryName}</span>
              <span className="text-xs text-[#6B7085] tabular-nums">{Math.round((c.total / total) * 100)}%</span>
              <b className="w-8 text-right tabular-nums">{c.total}</b>
            </Link>
            <span className="mt-1.5 block h-1 rounded-full bg-[#ECEEF5]"><span className={cn("block h-1 rounded-full", SHADES[i].split(" ")[0])} style={{ width: `${(c.total / max) * 100}%` }} /></span>
          </li>
        ))}
      </ul>
    </div>
  );
}
