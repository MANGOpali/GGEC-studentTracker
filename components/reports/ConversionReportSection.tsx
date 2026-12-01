"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

interface Row {
  key: string | null; name: string; total: number; contacted: number; won: number; lost: number;
  contactRate: number; winRate: number; avgHoursToFirstTouch: number | null;
}
interface Week { week: string; newLeads: number; won: number }

// Validated categorical slots 1–2 (blue, orange); orange is < 3:1 on white, so the
// weekly numbers are also available as a table.
const NEW_COLOR = "#257de0";
const WON_COLOR = "#f47230";

const RANGES = [
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
  { days: 365, label: "1 year" },
  { days: 0, label: "All time" },
];

function hours(h: number | null) {
  if (h === null) return "—";
  if (h < 1) return "< 1h";
  if (h < 48) return `${Math.round(h)}h`;
  return `${Math.round(h / 24)}d`;
}

function RateBar({ value }: { value: number }) {
  return (
    <div className="flex items-center gap-2 justify-end">
      <div className="w-16 h-1.5 bg-gray-100 rounded-full overflow-hidden hidden sm:block">
        <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${Math.min(100, value)}%` }} />
      </div>
      <span className="tabular-nums w-12 text-right">{value}%</span>
    </div>
  );
}

function ConversionTable({ rows, nameLabel, showTouch }: { rows: Row[]; nameLabel: string; showTouch?: boolean }) {
  if (rows.length === 0) return <p className="text-sm text-gray-400 py-8 text-center">No leads in this period</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-gray-100 text-xs text-gray-400 uppercase tracking-wider">
            <th className="text-left font-semibold px-5 py-2">{nameLabel}</th>
            <th className="text-right font-semibold px-3 py-2">Leads</th>
            <th className="text-right font-semibold px-3 py-2">Contacted</th>
            <th className="text-right font-semibold px-3 py-2">Won</th>
            <th className="text-right font-semibold px-3 py-2">Lost</th>
            <th className="text-right font-semibold px-3 py-2">Win rate</th>
            {showTouch && <th className="text-right font-semibold px-5 py-2" title="Average time from lead created to first call or status change">First touch</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-50">
          {rows.map((r) => (
            <tr key={r.key ?? "none"} className="hover:bg-gray-50">
              <td className={cn("px-5 py-2.5 font-medium", r.key ? "text-gray-800" : "text-orange-600")}>{r.name}</td>
              <td className="px-3 py-2.5 text-right tabular-nums text-gray-700">{r.total}</td>
              <td className="px-3 py-2.5 text-right tabular-nums text-gray-500">{r.contactRate}%</td>
              <td className="px-3 py-2.5 text-right tabular-nums text-gray-800 font-semibold">{r.won}</td>
              <td className="px-3 py-2.5 text-right tabular-nums text-gray-500">{r.lost}</td>
              <td className="px-3 py-2.5 text-right text-gray-800"><RateBar value={r.winRate} /></td>
              {showTouch && (
                <td className={cn("px-5 py-2.5 text-right tabular-nums",
                  r.avgHoursToFirstTouch !== null && r.avgHoursToFirstTouch > 48 ? "text-red-600 font-medium" : "text-gray-600")}>
                  {hours(r.avgHoursToFirstTouch)}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function ConversionReportSection() {
  const [days, setDays] = useState(90);
  const [showTable, setShowTable] = useState(false);
  const { data, isLoading } = useQuery<{ bySource: Row[]; byCounsellor: Row[]; weekly: Week[] }>({
    queryKey: ["report-conversion", days],
    queryFn: () => fetch(`/api/reports/conversion?days=${days}`).then((r) => r.json()),
    staleTime: 60_000,
    placeholderData: (prev) => prev,
  });

  const weekly = (data?.weekly ?? []).map((w) => ({ ...w, label: format(new Date(w.week), "d MMM") }));

  return (
    <div className="space-y-6">
      {/* Filters: one row above the charts */}
      <div className="flex gap-1.5">
        {RANGES.map((r) => (
          <button
            key={r.days}
            onClick={() => setDays(r.days)}
            className={cn(
              "px-3 py-1 rounded-full border text-xs font-medium transition-colors",
              days === r.days ? "bg-gray-900 text-white border-gray-900" : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50",
            )}
          >
            {r.label}
          </button>
        ))}
      </div>

      <Card className="shadow-sm border-gray-100 rounded-2xl">
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-base text-gray-800">Last 8 weeks — new leads vs won</CardTitle>
          <button onClick={() => setShowTable(!showTable)} className="text-xs text-blue-600 hover:underline">
            {showTable ? "Show chart" : "Show table"}
          </button>
        </CardHeader>
        <CardContent>
          {isLoading && !data ? (
            <Skeleton className="h-56" />
          ) : showTable ? (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-gray-400 uppercase tracking-wider border-b border-gray-100">
                  <th className="text-left font-semibold py-2">Week of</th>
                  <th className="text-right font-semibold py-2">New leads</th>
                  <th className="text-right font-semibold py-2">Won</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {weekly.map((w) => (
                  <tr key={w.week}>
                    <td className="py-1.5 text-gray-700">{w.label}</td>
                    <td className="py-1.5 text-right tabular-nums">{w.newLeads}</td>
                    <td className="py-1.5 text-right tabular-nums">{w.won}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={weekly} barGap={2} barCategoryGap="28%">
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f0f0f0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#666666" }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#666666" }} axisLine={false} tickLine={false} width={28} />
                <Tooltip
                  cursor={{ fill: "rgba(0,0,0,0.04)" }}
                  contentStyle={{ borderRadius: 8, border: "none", boxShadow: "0 4px 12px rgba(0,0,0,0.1)", fontSize: 12 }}
                  labelFormatter={(l) => `Week of ${l}`}
                />
                <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, color: "#191919" }} />
                <Bar dataKey="newLeads" name="New leads" fill={NEW_COLOR} radius={[4, 4, 0, 0]} maxBarSize={22} />
                <Bar dataKey="won" name="Won" fill={WON_COLOR} radius={[4, 4, 0, 0]} maxBarSize={22} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      <Card className="shadow-sm border-gray-100 rounded-2xl">
        <CardHeader><CardTitle className="text-base text-gray-800">By source — where do enrolments come from?</CardTitle></CardHeader>
        <CardContent className="p-0">
          {isLoading && !data ? <div className="p-6"><Skeleton className="h-40" /></div> : <ConversionTable rows={data?.bySource ?? []} nameLabel="Source" />}
        </CardContent>
      </Card>

      <Card className="shadow-sm border-gray-100 rounded-2xl">
        <CardHeader>
          <CardTitle className="text-base text-gray-800">Counsellor scorecard (study abroad)</CardTitle>
          <p className="text-xs text-gray-400">First touch = average time from a lead arriving to its first logged call or status change.</p>
        </CardHeader>
        <CardContent className="p-0">
          {isLoading && !data ? <div className="p-6"><Skeleton className="h-40" /></div> : <ConversionTable rows={data?.byCounsellor ?? []} nameLabel="Counsellor" showTouch />}
        </CardContent>
      </Card>
    </div>
  );
}
