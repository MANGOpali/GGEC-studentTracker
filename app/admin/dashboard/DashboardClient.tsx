"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { format } from "date-fns";
import { Users, UserPlus, Calendar, FileText, Plane, Award, CheckCircle, TrendingUp, BookOpen, CalendarCheck, AlertTriangle, UserX, ChevronRight, Clock3 } from "lucide-react";
import KPICard from "@/components/dashboard/KPICard";
import MyTasksWidget from "@/components/tasks/MyTasksWidget";
import { Skeleton } from "@/components/ui/skeleton";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const COLORS = ["#6366f1", "#f59e0b", "#10b981", "#ef4444", "#8b5cf6", "#06b6d4", "#f97316", "#ec4899"];

const fetchStats = () => fetch("/api/dashboard/stats").then((r) => r.json());
const fetchSources = () => fetch("/api/reports/sources").then((r) => r.json());
const fetchCountries = () => fetch("/api/reports/countries").then((r) => r.json());
const fetchAdmin = () => fetch("/api/dashboard/admin").then((r) => r.json());

const L = "/admin/leads";

interface PipelineStep { label: string; statuses: string[]; count: number }
interface TeamRow { id: string; name: string; active: number; overdue: number; dueToday: number; wonThisMonth: number }

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good Morning";
  if (hour < 17) return "Good Afternoon";
  return "Good Evening";
}

export default function AdminDashboardClient() {
  const { data: stats } = useQuery({ queryKey: ["dashboard-stats"], queryFn: fetchStats, staleTime: 30_000 });
  const { data: sourcesData } = useQuery({ queryKey: ["reports-sources"], queryFn: fetchSources, staleTime: 60_000 });
  const { data: countriesData } = useQuery({ queryKey: ["reports-countries"], queryFn: fetchCountries, staleTime: 60_000 });
  const { data: adminData } = useQuery({ queryKey: ["dashboard-admin"], queryFn: fetchAdmin, staleTime: 30_000 });

  const today = format(new Date(), "yyyy-MM-dd");
  const pipeline: PipelineStep[] = adminData?.pipeline ?? [];
  const team: TeamRow[] = adminData?.team ?? [];
  const unassigned: number = adminData?.unassigned ?? 0;
  const pipelineMax = Math.max(1, ...pipeline.map((p) => p.count));

  const sourceStats: Array<{ sourceName: string; total: number }> = sourcesData?.stats ?? [];
  const countryStats: Array<{ countryName: string; total: number }> = countriesData?.stats ?? [];

  return (
    <div>
      {/* Greeting */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{getGreeting()}! 👋</h1>
          <p className="text-sm text-gray-500 mt-0.5">Here&apos;s what&apos;s happening with your leads today.</p>
        </div>
        <p className="text-sm text-gray-400 hidden sm:block">
          {new Date().toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric" })}
        </p>
      </div>

      {/* Needs attention */}
      {stats && (stats.overdueFollowUps > 0 || unassigned > 0 || stats.staleNew > 0) && (
        <div className="flex flex-col sm:flex-row gap-3 mb-6">
          {stats.overdueFollowUps > 0 && (
            <Link href={`${L}?stage=overdue`} className="flex-1 flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 hover:bg-red-100 transition-colors">
              <AlertTriangle size={18} className="text-red-600 flex-shrink-0" />
              <span className="text-sm text-red-800"><b>{stats.overdueFollowUps}</b> overdue follow-up{stats.overdueFollowUps === 1 ? "" : "s"}</span>
              <ChevronRight size={16} className="ml-auto text-red-400" />
            </Link>
          )}
          {stats.staleNew > 0 && (
            <Link href={`${L}?stage=stale`} className="flex-1 flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 hover:bg-amber-100 transition-colors">
              <Clock3 size={18} className="text-amber-600 flex-shrink-0" />
              <span className="text-sm text-amber-800"><b>{stats.staleNew}</b> new lead{stats.staleNew === 1 ? "" : "s"} untouched for 48h+</span>
              <ChevronRight size={16} className="ml-auto text-amber-400" />
            </Link>
          )}
          {unassigned > 0 && (
            <Link href={`${L}?unassigned=1`} className="flex-1 flex items-center gap-3 rounded-xl border border-orange-200 bg-orange-50 px-4 py-3 hover:bg-orange-100 transition-colors">
              <UserX size={18} className="text-orange-600 flex-shrink-0" />
              <span className="text-sm text-orange-800"><b>{unassigned}</b> open study-abroad lead{unassigned === 1 ? "" : "s"} without a counsellor</span>
              <ChevronRight size={16} className="ml-auto text-orange-400" />
            </Link>
          )}
        </div>
      )}

      {/* Study Abroad KPIs */}
      <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Study Abroad</p>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
        {!stats ? (
          Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-xl" />)
        ) : (
          <>
            <KPICard title="Total Leads" value={stats.totalLeads} icon={Users} color="blue" href={L} />
            <KPICard title="Today's Leads" value={stats.todaysLeads} icon={UserPlus} color="teal" href={`${L}?dateFrom=${today}&dateTo=${today}`} />
            <KPICard title="New (Uncontacted)" value={stats.newLeads} icon={TrendingUp} color="purple" href={`${L}?stage=new`} />
            <KPICard title="Follow-ups Today" value={stats.followUpsDueToday} icon={Calendar} color="amber" href={`${L}?stage=due_today`}
              subtitle={stats.overdueFollowUps > 0 ? `+${stats.overdueFollowUps} overdue` : undefined} />
            <KPICard title="Counselling Done" value={stats.counsellingCompleted} icon={CheckCircle} color="green" subtitle="This month" href={`${L}?status=COUNSELLING_COMPLETED`} />
            <KPICard title="Applications" value={stats.applications} icon={FileText} color="blue" href={`${L}?status=APPLICATION_STARTED,APPLICATION_SUBMITTED,OFFER_RECEIVED`} />
            <KPICard title="Visa Process" value={stats.visaProcess} icon={Plane} color="purple" href={`${L}?status=VISA_PROCESS`} />
            <KPICard title="Enrolled" value={stats.enrolled} icon={Award} color="green" href={`${L}?status=ENROLLED`} />
          </>
        )}
      </div>

      {/* Classes & Bookings KPIs */}
      <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2 mt-6">Classes & Bookings</p>
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4 mb-8">
        {!stats ? (
          Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-xl" />)
        ) : (
          <>
            <KPICard title="IELTS Class Leads" value={stats.ieltsLeads} icon={BookOpen} color="amber" href="/admin/students?leadType=IELTS_CLASS"
              subtitle={stats.ieltsInClass > 0 ? `${stats.ieltsInClass} in class` : undefined} />
            <KPICard title="PTE Class Leads" value={stats.pteLeads} icon={BookOpen} color="purple" href="/admin/students?leadType=PTE_CLASS"
              subtitle={stats.pteInClass > 0 ? `${stats.pteInClass} in class` : undefined} />
            <KPICard title="Date Bookings" value={stats.dateBookingLeads} icon={CalendarCheck} color="teal" href="/admin/students?leadType=DATE_BOOKING"
              subtitle={stats.bookingsConfirmed > 0 ? `${stats.bookingsConfirmed} confirmed` : undefined} />
          </>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        {/* Study-abroad pipeline */}
        <Card className="shadow-sm border-gray-100 rounded-2xl">
          <CardHeader><CardTitle className="text-base text-gray-800">Study Abroad Pipeline</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {!adminData ? (
              <Skeleton className="h-56" />
            ) : (
              pipeline.map((step) => (
                <Link
                  key={step.label}
                  href={`${L}?leadType=STUDY_ABROAD&status=${step.statuses.join(",")}`}
                  className="flex items-center gap-3 group"
                >
                  <span className="w-24 text-xs text-gray-500 flex-shrink-0 group-hover:text-blue-700">{step.label}</span>
                  <div className="flex-1 h-6 bg-gray-50 rounded-md overflow-hidden">
                    <div
                      className="h-full bg-blue-500/80 group-hover:bg-blue-600 rounded-md transition-all"
                      style={{ width: `${step.count > 0 ? Math.max(3, (step.count / pipelineMax) * 100) : 0}%` }}
                    />
                  </div>
                  <span className="w-10 text-right text-sm font-semibold text-gray-800 tabular-nums">{step.count}</span>
                </Link>
              ))
            )}
          </CardContent>
        </Card>

        {/* Counsellor workload */}
        <Card className="shadow-sm border-gray-100 rounded-2xl">
          <CardHeader><CardTitle className="text-base text-gray-800">Counsellor Workload</CardTitle></CardHeader>
          <CardContent className="p-0">
            {!adminData ? (
              <div className="p-6"><Skeleton className="h-48" /></div>
            ) : team.length === 0 ? (
              <p className="text-sm text-gray-400 py-10 text-center">No active counsellors</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-100 text-xs text-gray-400 uppercase tracking-wider">
                    <th className="text-left font-semibold px-5 py-2">Counsellor</th>
                    <th className="text-right font-semibold px-3 py-2">Open</th>
                    <th className="text-right font-semibold px-3 py-2">Today</th>
                    <th className="text-right font-semibold px-3 py-2">Overdue</th>
                    <th className="text-right font-semibold px-5 py-2" title="Won this month">Won (month)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {team.map((c) => (
                    <tr key={c.id} className="hover:bg-gray-50">
                      <td className="px-5 py-2.5">
                        <Link href={`${L}?counsellorId=${c.id}`} className="font-medium text-gray-800 hover:text-blue-700">{c.name}</Link>
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-gray-700">{c.active}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        <Link href={`${L}?counsellorId=${c.id}&stage=due_today`} className={c.dueToday ? "text-amber-600 font-semibold hover:underline" : "text-gray-300"}>{c.dueToday}</Link>
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        <Link href={`${L}?counsellorId=${c.id}&stage=overdue`} className={c.overdue ? "text-red-600 font-semibold hover:underline" : "text-gray-300"}>{c.overdue}</Link>
                      </td>
                      <td className="px-5 py-2.5 text-right tabular-nums text-emerald-600 font-semibold">{c.wonThisMonth}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="shadow-sm border-gray-100 rounded-2xl">
          <CardHeader><CardTitle className="text-base text-gray-800">Leads by Source</CardTitle></CardHeader>
          <CardContent>
            {sourceStats.length > 0 ? (
              <ResponsiveContainer width="100%" height={250}>
                <BarChart data={sourceStats.slice(0, 8)} barSize={32}>
                  <defs>
                    {sourceStats.slice(0, 8).map((_, i) => (
                      <linearGradient key={i} id={`barGrad${i}`} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={COLORS[i % COLORS.length]} stopOpacity={1} />
                        <stop offset="100%" stopColor={COLORS[i % COLORS.length]} stopOpacity={0.55} />
                      </linearGradient>
                    ))}
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f0f0f0" />
                  <XAxis dataKey="sourceName" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ borderRadius: 8, border: "none", boxShadow: "0 4px 12px rgba(0,0,0,0.1)" }} />
                  <Bar dataKey="total" radius={[6, 6, 0, 0]}>
                    {sourceStats.slice(0, 8).map((_, i) => (
                      <Cell key={i} fill={`url(#barGrad${i})`} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <Skeleton className="h-48" />
            )}
          </CardContent>
        </Card>

        <Card className="shadow-sm border-gray-100 rounded-2xl">
          <CardHeader><CardTitle className="text-base text-gray-800">Leads by Country</CardTitle></CardHeader>
          <CardContent>
            {countryStats.length > 0 ? (
              <ResponsiveContainer width="100%" height={260}>
                <PieChart>
                  <Pie data={countryStats.slice(0, 8)} cx="50%" cy="45%" outerRadius={85} innerRadius={35}
                    dataKey="total" nameKey="countryName" paddingAngle={3}>
                    {countryStats.slice(0, 8).map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} stroke="none" />)}
                  </Pie>
                  <Tooltip contentStyle={{ borderRadius: 8, border: "none", boxShadow: "0 4px 12px rgba(0,0,0,0.1)" }} />
                  <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <Skeleton className="h-48" />
            )}
          </CardContent>
        </Card>
      </div>

      <div className="mt-6">
        <MyTasksWidget />
      </div>
    </div>
  );
}
