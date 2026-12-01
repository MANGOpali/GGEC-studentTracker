"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { GraduationCap, Search, X, AlertTriangle } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/components/ui/use-toast";
import { cn, formatDate } from "@/lib/utils";
import CountryFlag from "@/components/ui/CountryFlag";
import { APPLICATION_STATUSES, APPLICATION_STATUS_LABEL } from "@/lib/applications";

type App = {
  id: string; status: string; universityName: string; course: string | null; intake: string | null;
  appliedAt: string | null; decisionAt: string | null; notes: string | null; updatedAt: string;
  leadDbId: string; leadId: string; studentName: string; phone: string; country: string | null; counsellor: string | null;
};
type Resp = { data: App[]; counts: Record<string, number> };

const STATUS_CLS: Record<string, string> = Object.fromEntries(APPLICATION_STATUSES.map((s) => [s.key, s.cls]));
const STALE_DAYS = 21;

const TABS: { key: string; label: string }[] = [
  { key: "active", label: "In progress" },
  { key: "action", label: "Needs action" },
  ...APPLICATION_STATUSES.map((s) => ({ key: s.key, label: s.label })),
  { key: "all", label: "All" },
];

function actionHint(a: App): string | null {
  if (a.status === "CONDITIONAL_OFFER") return "Meet offer conditions";
  if (a.status === "UNCONDITIONAL_OFFER") return "Pay deposit / accept";
  if (a.status === "APPLIED") {
    const since = new Date(a.appliedAt ?? a.updatedAt).getTime();
    const days = Math.floor((Date.now() - since) / 86_400_000);
    if (days >= STALE_DAYS) return `No decision for ${days} days — chase university`;
  }
  return null;
}

/** University applications across all of my leads (counsellor) or everyone's (admin). */
export default function ApplicationsListClient({ role }: { role: "ADMIN" | "COUNSELLOR" }) {
  return (
    <Suspense fallback={<Skeleton className="h-64 rounded-2xl" />}>
      <Applications role={role} />
    </Suspense>
  );
}

function Applications({ role }: { role: "ADMIN" | "COUNSELLOR" }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const qc = useQueryClient();
  const { toast } = useToast();
  const status = sp.get("status") || "active";
  const urlSearch = sp.get("search") || "";
  const counsellorId = sp.get("counsellorId") || "";
  const [search, setSearch] = useState(urlSearch);

  function setParams(patch: Record<string, string | null>) {
    const p = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(patch)) { if (v) p.set(k, v); else p.delete(k); }
    if (p.get("status") === "active") p.delete("status");
    const q = p.toString();
    router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
  }
  useEffect(() => { setSearch(urlSearch); }, [urlSearch]);
  useEffect(() => {
    if (search === urlSearch) return;
    const t = setTimeout(() => setParams({ search: search.trim() || null }), 400);
    return () => clearTimeout(t);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, urlSearch]);

  const qs = new URLSearchParams();
  if (status !== "all") qs.set("status", status);
  if (urlSearch) qs.set("search", urlSearch);
  if (counsellorId) qs.set("counsellorId", counsellorId);

  const { data, isLoading } = useQuery<Resp>({
    queryKey: ["applications-list", qs.toString()],
    queryFn: () => fetch(`/api/applications?${qs}`).then((r) => r.json()),
    staleTime: 30_000,
    placeholderData: (prev) => prev,
  });
  const { data: refData } = useQuery({
    queryKey: ["reference"],
    queryFn: () => fetch("/api/reference").then((r) => r.json()),
    staleTime: 10 * 60_000,
    enabled: role === "ADMIN",
  });

  const apps = data?.data ?? [];
  const counts = data?.counts ?? {};

  async function changeStatus(a: App, next: string) {
    const res = await fetch(`/api/leads/${a.leadDbId}/applications/${a.id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: next }),
    });
    if (!res.ok) {
      toast({ variant: "destructive", title: "Could not update", description: (await res.json().catch(() => null))?.error });
      return;
    }
    toast({ title: `${a.studentName}: ${APPLICATION_STATUS_LABEL[next]}` });
    qc.invalidateQueries({ queryKey: ["applications-list"] });
    qc.invalidateQueries({ queryKey: ["counsellor-dashboard"] });
    qc.invalidateQueries({ queryKey: ["lead", a.leadDbId] });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[28px] sm:text-[30px] leading-tight font-extrabold tracking-tight text-[#14162B]">{role === "COUNSELLOR" ? "My Applications" : "Applications"}</h1>
          <p className="text-sm text-gray-500 mt-0.5">University applications across {role === "COUNSELLOR" ? "your" : "all"} students</p>
        </div>
        <div className="flex items-center gap-2 w-full sm:w-auto">
          {role === "ADMIN" && (
            <Select value={counsellorId || "all"} onValueChange={(v) => setParams({ counsellorId: v === "all" ? null : v })}>
              <SelectTrigger className="w-44 h-9 text-sm bg-white"><SelectValue placeholder="All counsellors" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All counsellors</SelectItem>
                {(refData?.counsellors ?? []).map((c: { id: string; name: string }) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
          <div className="relative flex-1 sm:flex-none">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <Input className="pl-8 h-9 sm:w-64 text-sm bg-white" placeholder="Student, university, course…" value={search} onChange={(e) => setSearch(e.target.value)} />
            {search && <button onClick={() => setSearch("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400"><X size={13} /></button>}
          </div>
        </div>
      </div>

      {/* Status tabs */}
      <div className="flex gap-1 p-1 rounded-2xl bg-[#E9EBF4] overflow-x-auto no-scrollbar w-fit max-w-full">
        {TABS.filter((t) => ["active", "action", "all"].includes(t.key) || counts[t.key]).map((t) => {
          const active = status === t.key;
          const n = counts[t.key];
          return (
            <button
              key={t.key}
              onClick={() => setParams({ status: t.key })}
              className={cn(
                "flex items-center gap-1.5 h-9 px-3.5 rounded-xl text-[13px] font-semibold whitespace-nowrap transition-colors",
                active ? "bg-white text-[#3730A3] shadow-[0_1px_3px_rgba(20,22,43,0.08)]" : "text-[#6B7085] hover:text-[#14162B]",
              )}
            >
              {t.key === "action" && <AlertTriangle size={12} className="text-amber-500" />}
              {t.label}
              {n !== undefined && (
                <span className={cn("text-[11px] px-1.5 py-0.5 rounded-full tabular-nums",
                  t.key === "action" && n > 0 ? "bg-amber-100 text-amber-700" : active ? "bg-indigo-50 text-[#3730A3]" : "bg-white/70 text-[#4B5065]")}>{n}</span>
              )}
            </button>
          );
        })}
      </div>

      {isLoading && !data ? (
        <div className="space-y-2">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-16 rounded-xl" />)}</div>
      ) : apps.length === 0 ? (
        <div className="text-center py-14 bg-white rounded-[22px] text-[#8A8FA3]">
          <GraduationCap size={32} className="mx-auto mb-2 opacity-30" />
          <p className="text-sm">{urlSearch ? "No applications match" : status === "action" ? "Nothing needs action right now 🎉" : "No applications here yet"}</p>
          {!urlSearch && counts.all === 0 && <p className="text-xs mt-1">Add applications from a student&apos;s <b>Applications</b> tab.</p>}
        </div>
      ) : (
        <div className="bg-white rounded-[22px] divide-y divide-[#F0F1F6]">
          {apps.map((a) => {
            const hint = actionHint(a);
            return (
              <div key={a.id} className="flex flex-col md:flex-row md:items-center gap-2 px-4 py-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Link href={`/leads/${a.leadDbId}#applications`} className="text-sm font-semibold text-gray-900 hover:text-indigo-700">{a.studentName}</Link>
                    <span className="text-[10px] font-mono text-gray-400 bg-gray-100 px-1.5 py-0.5 rounded">{a.leadId}</span>
                    {a.country && <CountryFlag country={a.country} />}
                    {role === "ADMIN" && a.counsellor && <span className="text-[11px] text-indigo-600">{a.counsellor}</span>}
                  </div>
                  <p className="text-sm text-gray-700 truncate">
                    {a.universityName}
                    {a.course && <span className="text-gray-500"> · {a.course}</span>}
                    {a.intake && <span className="text-gray-400"> · {a.intake}</span>}
                  </p>
                  <p className="text-[11px] text-gray-400">
                    {a.appliedAt ? `Applied ${formatDate(a.appliedAt)}` : "Not applied yet"}
                    {a.decisionAt && ` · decision ${formatDate(a.decisionAt)}`}
                    {` · updated ${formatDate(a.updatedAt)}`}
                  </p>
                </div>
                {hint && (
                  <span className="text-[11px] font-medium text-amber-700 bg-amber-50 px-2 py-1 rounded-lg whitespace-nowrap self-start md:self-auto">{hint}</span>
                )}
                <select
                  value={a.status}
                  onChange={(e) => changeStatus(a, e.target.value)}
                  className={cn("h-8 px-2 text-xs font-medium rounded-lg border-0 cursor-pointer md:w-48", STATUS_CLS[a.status])}
                  title="Change status"
                >
                  {APPLICATION_STATUSES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                </select>
              </div>
            );
          })}
          {apps.length >= 300 && <p className="px-4 py-3 text-xs text-gray-400 text-center">Showing the 300 most recently updated — use search to narrow down.</p>}
        </div>
      )}
    </div>
  );
}
