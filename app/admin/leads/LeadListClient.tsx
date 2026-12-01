"use client";

import { useState, useEffect, useCallback, Suspense } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { startOfDay, endOfDay, differenceInCalendarDays } from "date-fns";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Search, Download, ChevronLeft, ChevronRight, ArrowRight, X, SlidersHorizontal, UserPlus, Archive, CheckSquare, PhoneCall, Shuffle } from "lucide-react";
import LogCallDialog, { type CallTarget } from "@/components/leads/LogCallDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import StatusBadge from "@/components/leads/StatusBadge";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/use-toast";
import { formatDate, formatRelative, ALL_STATUSES, STATUS_LABELS, LEAD_TYPE_LABELS, LEAD_TYPE_COLORS } from "@/lib/utils";
import { cn } from "@/lib/utils";
import CountryFlag from "@/components/ui/CountryFlag";
import { LEAD_STAGES, FOLLOWUP_EXCLUDED_STATUSES } from "@/lib/leadStages";
import { useFloatingMenu } from "@/lib/useFloatingMenu";

interface Lead {
  id: string;
  leadId: string;
  studentName: string;
  phone: string;
  educationLevel: string;
  status: string;
  leadType: string;
  createdAt: string;
  nextFollowUpAt: string | null;
  lastContactedAt: string | null;
  country: { name: string } | null;
  source: { name: string };
  branch: { name: string } | null;
  assignedCounsellor: { id: string; name: string } | null;
  teacherId: string | null;
  teacher: { id: string; name: string } | null;
  classType: string | null;
  studentStatus: string | null;
}


const fetchRef = () => fetch("/api/reference").then((r) => r.json());

const TYPE_DOT: Record<string, string> = {
  STUDY_ABROAD: "bg-indigo-500",
  IELTS_CLASS:  "bg-violet-500",
  PTE_CLASS:    "bg-orange-500",
  DATE_BOOKING: "bg-teal-500",
};

// Inline counsellor assign cell with popover
function CounsellorCell({ lead, counsellors, onAssign }: {
  lead: Lead;
  counsellors: { id: string; name: string }[];
  onAssign: (leadId: string, counsellorId: string) => void;
}) {
  const { open, setOpen, toggle, ref, btnRef, style } = useFloatingMenu({ width: 180, align: "left" });

  return (
    <div ref={ref} className="relative">
      <button
        ref={btnRef}
        onClick={toggle}
        aria-haspopup="menu"
        aria-expanded={open}
        className={cn(
          "flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs font-medium transition-colors",
          lead.assignedCounsellor
            ? "text-indigo-700 bg-indigo-50 hover:bg-indigo-100"
            : "text-gray-400 border border-dashed border-gray-300 hover:border-indigo-400 hover:text-indigo-500"
        )}
      >
        {lead.assignedCounsellor ? (
          <>
            <div className="w-5 h-5 rounded-full bg-indigo-600 text-white text-[10px] font-bold flex items-center justify-center flex-shrink-0">
              {lead.assignedCounsellor.name.charAt(0)}
            </div>
            <span className="max-w-[80px] truncate">{lead.assignedCounsellor.name}</span>
          </>
        ) : (
          <>
            <UserPlus size={12} />
            <span>Assign</span>
          </>
        )}
      </button>

      {open && (
        <div role="menu" style={style} className="fixed z-[60] bg-white border border-gray-200 rounded-xl shadow-lg py-1">
          <button
            className="w-full text-left px-3 py-1.5 text-xs text-gray-500 hover:bg-gray-50"
            onClick={() => { onAssign(lead.id, ""); setOpen(false); }}
          >
            No counsellor
          </button>
          {counsellors.map((c) => (
            <button
              key={c.id}
              className={cn(
                "w-full text-left px-3 py-1.5 text-xs hover:bg-indigo-50 flex items-center gap-2",
                lead.assignedCounsellor?.id === c.id ? "text-indigo-700 font-medium" : "text-gray-700"
              )}
              onClick={() => { onAssign(lead.id, c.id); setOpen(false); }}
            >
              <div className="w-5 h-5 rounded-full bg-indigo-100 text-indigo-700 text-[10px] font-bold flex items-center justify-center flex-shrink-0">
                {c.name.charAt(0)}
              </div>
              {c.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// Inline teacher assign cell with popover
function TeacherCell({ lead, teachers, onAssign }: {
  lead: Lead;
  teachers: { id: string; name: string }[];
  onAssign: (leadId: string, teacherId: string) => void;
}) {
  const { open, setOpen, toggle, ref, btnRef, style } = useFloatingMenu({ width: 180, align: "left" });

  return (
    <div ref={ref} className="relative">
      <button
        ref={btnRef}
        onClick={toggle}
        aria-haspopup="menu"
        aria-expanded={open}
        className={cn(
          "flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs font-medium transition-colors",
          lead.teacher
            ? "text-emerald-700 bg-emerald-50 hover:bg-emerald-100"
            : "text-gray-400 border border-dashed border-gray-300 hover:border-indigo-400 hover:text-indigo-500"
        )}
      >
        {lead.teacher ? (
          <>
            <div className="w-5 h-5 rounded-full bg-emerald-600 text-white text-[10px] font-bold flex items-center justify-center flex-shrink-0">
              {lead.teacher.name.charAt(0)}
            </div>
            <span className="max-w-[80px] truncate">{lead.teacher.name}</span>
          </>
        ) : (
          <>
            <UserPlus size={12} />
            <span>Assign</span>
          </>
        )}
      </button>

      {open && (
        <div role="menu" style={style} className="fixed z-[60] bg-white border border-gray-200 rounded-xl shadow-lg py-1">
          <button
            className="w-full text-left px-3 py-1.5 text-xs text-gray-500 hover:bg-gray-50"
            onClick={() => { onAssign(lead.id, ""); setOpen(false); }}
          >
            No teacher
          </button>
          {teachers.map((t) => (
            <button
              key={t.id}
              className={cn(
                "w-full text-left px-3 py-1.5 text-xs hover:bg-indigo-50 flex items-center gap-2",
                lead.teacherId === t.id ? "text-emerald-700 font-medium" : "text-gray-700"
              )}
              onClick={() => { onAssign(lead.id, t.id); setOpen(false); }}
            >
              <div className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-bold flex items-center justify-center flex-shrink-0">
                {t.name.charAt(0)}
              </div>
              {t.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

type Role = "ADMIN" | "COUNSELLOR" | "RECEPTIONIST" | "TEACHER";

const FILTER_KEYS = ["status", "countryId", "sourceId", "counsellorId", "branchId"] as const;
type FilterKey = (typeof FILTER_KEYS)[number];

const TABS: { key: string; label: string; adminOnly?: boolean }[] = [
  { key: "ALL",          label: "All" },
  { key: "STUDY_ABROAD", label: "Study Abroad" },
  { key: "IELTS_CLASS",  label: "IELTS" },
  { key: "PTE_CLASS",    label: "PTE" },
  { key: "DATE_BOOKING", label: "Date Booking" },
  { key: "UNASSIGNED",   label: "Unassigned", adminOnly: true },
];

const STAGE_CHIP: Record<string, { on: string; off: string; dot: string }> = {
  blue:   { on: "bg-indigo-600 text-white border-indigo-600",       off: "text-indigo-700 border-indigo-200 hover:bg-indigo-50",       dot: "bg-indigo-500" },
  orange: { on: "bg-orange-500 text-white border-orange-500",   off: "text-orange-700 border-orange-200 hover:bg-orange-50", dot: "bg-orange-500" },
  amber:  { on: "bg-amber-500 text-white border-amber-500",     off: "text-amber-700 border-amber-200 hover:bg-amber-50",    dot: "bg-amber-500" },
  red:    { on: "bg-red-600 text-white border-red-600",         off: "text-red-700 border-red-200 hover:bg-red-50",          dot: "bg-red-500" },
  violet: { on: "bg-violet-600 text-white border-violet-600",   off: "text-violet-700 border-violet-200 hover:bg-violet-50", dot: "bg-violet-500" },
  green:  { on: "bg-emerald-600 text-white border-emerald-600", off: "text-emerald-700 border-emerald-200 hover:bg-emerald-50", dot: "bg-emerald-500" },
  gray:   { on: "bg-gray-700 text-white border-gray-700",       off: "text-gray-600 border-gray-200 hover:bg-gray-50",       dot: "bg-gray-400" },
};

function FollowUpCell({ lead }: { lead: Lead }) {
  const excluded = (FOLLOWUP_EXCLUDED_STATUSES as readonly string[]).includes(lead.status);
  const todayStart = startOfDay(new Date());
  const todayEnd = endOfDay(new Date());

  let label = "Not set";
  let cls = "text-gray-300";
  if (excluded) {
    label = "—";
  } else if (lead.nextFollowUpAt) {
    const next = new Date(lead.nextFollowUpAt);
    if (next < todayStart) {
      const days = differenceInCalendarDays(todayStart, next);
      label = `${days}d overdue`;
      cls = "text-red-600 font-semibold";
    } else if (next <= todayEnd) {
      label = "Today";
      cls = "text-amber-600 font-semibold";
    } else {
      label = formatDate(next);
      cls = "text-gray-700";
    }
  }

  return (
    <div className="whitespace-nowrap">
      <div className={cn("text-xs", cls)}>{label}</div>
      <div className="text-[10px] text-gray-400 mt-0.5">
        {lead.lastContactedAt ? `Contacted ${formatRelative(lead.lastContactedAt)}` : "Never contacted"}
      </div>
    </div>
  );
}

export default function LeadListClient(props: { role?: Role; title?: string }) {
  // useSearchParams needs a Suspense boundary for static rendering
  return (
    <Suspense fallback={<Skeleton className="h-96 rounded-2xl" />}>
      <LeadList {...props} />
    </Suspense>
  );
}

function LeadList({ role = "ADMIN", title = "All Leads" }: { role?: Role; title?: string }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const qs = searchParams.toString();
  const isAdmin = role === "ADMIN";

  // ── State lives in the URL so Back / refresh / shared links keep it ──
  const page = Math.max(1, Number(searchParams.get("page")) || 1);
  const pageSize = Number(searchParams.get("pageSize")) || 20;
  const tab = searchParams.get("unassigned") === "1" ? "UNASSIGNED" : (searchParams.get("leadType") || "ALL");
  const stage = searchParams.get("stage") || "";
  const urlSearch = searchParams.get("search") || "";
  const filters = Object.fromEntries(FILTER_KEYS.map((k) => [k, searchParams.get(k) || ""])) as Record<FilterKey, string>;

  const [search, setSearch] = useState(urlSearch);
  const [showFilters, setShowFilters] = useState(FILTER_KEYS.some((k) => searchParams.get(k)));
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkWorking, setBulkWorking] = useState(false);
  const [callTarget, setCallTarget] = useState<CallTarget | null>(null);
  const [autoAssigning, setAutoAssigning] = useState(false);

  const updateParams = useCallback((patch: Record<string, string | null>) => {
    const p = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(patch)) {
      if (v) p.set(k, v); else p.delete(k);
    }
    if (!("page" in patch)) p.delete("page");
    const next = p.toString();
    router.replace(next ? `${pathname}?${next}` : pathname, { scroll: false });
  }, [pathname, router]);

  // Keep the input in sync when the URL changes (e.g. Back button)
  useEffect(() => { setSearch(urlSearch); }, [urlSearch]);

  // Debounced search → URL
  useEffect(() => {
    if (search === urlSearch) return;
    const t = setTimeout(() => updateParams({ search: search.trim() || null }), 400);
    return () => clearTimeout(t);
  }, [search, urlSearch, updateParams]);

  // Clear selection whenever the view changes
  useEffect(() => { setSelected(new Set()); }, [qs]);

  const { data: refData } = useQuery({ queryKey: ["reference"], queryFn: fetchRef, staleTime: 10 * 60_000 });

  const apiParams = new URLSearchParams(qs);
  apiParams.set("page", String(page));
  apiParams.set("pageSize", String(pageSize));

  const countParams = new URLSearchParams(qs);
  countParams.delete("page");
  countParams.delete("pageSize");
  const countQs = countParams.toString();

  const { data: leadsData, isLoading } = useQuery({
    queryKey: ["leads", apiParams.toString()],
    queryFn: () => fetch(`/api/leads?${apiParams}`).then((r) => r.json()),
    staleTime: 30_000,
    placeholderData: (prev) => prev,
  });

  const { data: countsData } = useQuery({
    queryKey: ["leads", "counts", countQs],
    queryFn: () => fetch(`/api/leads/counts?${countQs}`).then((r) => r.json()),
    staleTime: 30_000,
    placeholderData: (prev) => prev,
  });
  const typeCounts: Record<string, number> = countsData?.types ?? {};
  const stageCounts: Record<string, number> = countsData?.stages ?? {};

  const leads: Lead[] = leadsData?.data ?? [];
  const total: number = leadsData?.total ?? 0;
  const totalPages: number = Math.max(1, leadsData?.totalPages ?? 1);
  const teachers: { id: string; name: string }[] = refData?.teachers ?? [];
  const counsellors: { id: string; name: string }[] = refData?.counsellors ?? [];

  // Selection helpers
  const allPageIds = leads.map((l) => l.id);
  const allSelected = allPageIds.length > 0 && allPageIds.every((id) => selected.has(id));
  const someSelected = allPageIds.some((id) => selected.has(id)) && !allSelected;

  function toggleSelectAll() {
    if (allSelected) {
      setSelected((prev) => { const next = new Set(prev); allPageIds.forEach((id) => next.delete(id)); return next; });
    } else {
      setSelected((prev) => new Set([...prev, ...allPageIds]));
    }
  }

  function toggleSelect(id: string) {
    setSelected((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  }

  async function bulkAction(fn: (id: string) => Promise<void>) {
    setBulkWorking(true);
    try {
      for (const id of selected) {
        await fn(id);
      }
      queryClient.invalidateQueries({ queryKey: ["leads"] });
      setSelected(new Set());
    } finally {
      setBulkWorking(false);
    }
  }

  async function bulkChangeStatus(status: string) {
    if (!status) return;
    const count = selected.size;
    await bulkAction((id) =>
      fetch(`/api/leads/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      }).then(() => {})
    );
    toast({ title: `Updated ${count} leads to ${STATUS_LABELS[status] ?? status}` });
  }

  async function bulkArchive() {
    const count = selected.size;
    if (!window.confirm(`Archive ${count} lead${count === 1 ? "" : "s"}? This will remove them from active lists.`)) return;
    await bulkAction((id) => fetch(`/api/leads/${id}`, { method: "DELETE" }).then(() => {}));
    toast({ title: `Archived ${count} leads` });
  }

  function handleExport() {
    window.open(`/api/leads/export?${countQs}`, "_blank");
  }

  async function assignCounsellor(leadId: string, counsellorId: string) {
    await fetch(`/api/leads/${leadId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ assignedCounsellorId: counsellorId }),
    });
    queryClient.invalidateQueries({ queryKey: ["leads"] });
  }

  async function assignTeacher(leadId: string, teacherId: string) {
    await fetch(`/api/leads/${leadId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ teacherId }),
    });
    queryClient.invalidateQueries({ queryKey: ["leads"] });
  }

  async function autoAssignAll() {
    if (!window.confirm("Assign every open, unassigned study-abroad lead to the counsellor with the fewest open leads?")) return;
    setAutoAssigning(true);
    try {
      const res = await fetch("/api/leads/auto-assign", { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      const detail = Object.entries(json.perCounsellor as Record<string, number>).map(([n, c]) => `${n}: ${c}`).join(", ");
      toast({ title: `Assigned ${json.assigned} lead${json.assigned === 1 ? "" : "s"}`, description: detail || undefined });
      queryClient.invalidateQueries({ queryKey: ["leads"] });
    } catch {
      toast({ variant: "destructive", title: "Auto-assign failed" });
    } finally {
      setAutoAssigning(false);
    }
  }

  function selectTab(key: string) {
    if (key === "UNASSIGNED") updateParams({ unassigned: "1", leadType: null });
    else updateParams({ unassigned: null, leadType: key === "ALL" ? null : key });
  }

  function clearFilters() {
    setSearch("");
    router.replace(pathname, { scroll: false });
  }

  const activeFilterCount = FILTER_KEYS.filter((k) => filters[k]).length;
  const hasFilters = activeFilterCount > 0 || !!urlSearch || !!stage || tab !== "ALL";
  const visibleTabs = TABS.filter((t) => !t.adminOnly || isAdmin);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[28px] sm:text-[30px] leading-tight font-extrabold tracking-tight text-[#14162B]">{title}</h1>
          <p className="text-sm text-[#6B7085] mt-1">
            {isLoading ? "Loading…" : `${total.toLocaleString()} ${hasFilters ? "matching" : "total"}`}
          </p>
        </div>
        <div className="flex gap-2">
          {isAdmin && tab === "UNASSIGNED" && (
            <Button variant="outline" size="sm" onClick={autoAssignAll} disabled={autoAssigning} className="gap-1.5 border-orange-200 text-orange-700 hover:bg-orange-50">
              <Shuffle size={14} />{autoAssigning ? "Assigning…" : "Auto-assign all"}
            </Button>
          )}
          {isAdmin && (
            <button onClick={handleExport} className="hidden sm:inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-white text-sm font-semibold text-[#14162B] hover:bg-[#ECEEF5]">
              <Download size={15} />Export CSV
            </button>
          )}
        </div>
      </div>

      {/* Type tabs */}
      <div className="flex gap-1 p-1 rounded-2xl bg-[#E9EBF4] overflow-x-auto no-scrollbar w-fit max-w-full">
        {visibleTabs.map((t) => {
          const active = tab === t.key;
          const count = typeCounts[t.key];
          return (
            <button
              key={t.key}
              onClick={() => selectTab(t.key)}
              className={cn(
                "flex items-center gap-1.5 h-9 px-3.5 rounded-xl text-[13px] font-semibold whitespace-nowrap transition-colors",
                active ? "bg-white text-[#3730A3] shadow-[0_1px_3px_rgba(20,22,43,0.08)]" : "text-[#6B7085] hover:text-[#14162B]",
                t.key === "UNASSIGNED" && !active && (count ?? 0) > 0 && "text-orange-700",
              )}
            >
              {t.label}
              {count !== undefined && (
                <span className={cn(
                  "text-[11px] px-1.5 py-px rounded-full tabular-nums",
                  active ? "bg-indigo-50 text-[#3730A3]" : "bg-white/70 text-[#4B5065]",
                )}>
                  {count.toLocaleString()}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Stage chips */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {LEAD_STAGES.map((s) => {
          const active = stage === s.key;
          const style = STAGE_CHIP[s.color];
          return (
            <button
              key={s.key}
              onClick={() => updateParams({ stage: active ? null : s.key })}
              className={cn(
                "flex items-center gap-1.5 h-8 px-3 rounded-full border text-xs font-semibold whitespace-nowrap transition-colors",
                active ? style.on : cn("bg-white border-transparent", style.off),
              )}
            >
              {!active && <span className={cn("w-1.5 h-1.5 rounded-full", style.dot)} />}
              {s.label}
              <span className="tabular-nums opacity-80">{stageCounts[s.key] ?? "…"}</span>
            </button>
          );
        })}
      </div>

      {/* Search + Filter Bar */}
      <div className="bg-white rounded-[22px] p-3 space-y-3">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <Input
              placeholder="Search name, phone, email, Lead ID…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 h-10 rounded-xl bg-[#F3F5FB] border-transparent focus:bg-white text-sm"
            />
            {search && (
              <button onClick={() => setSearch("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                <X size={13} />
              </button>
            )}
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowFilters(!showFilters)}
            className={cn("gap-1.5 h-10 rounded-xl shrink-0 border-[#E6E8F0]", showFilters && "bg-indigo-50 border-indigo-200 text-[#3730A3]")}
          >
            <SlidersHorizontal size={13} />
            Filters
            {activeFilterCount > 0 && (
              <span className="w-4 h-4 rounded-full bg-[#4F46E5] text-white text-[10px] flex items-center justify-center font-semibold">
                {activeFilterCount}
              </span>
            )}
          </Button>
          {hasFilters && (
            <Button variant="ghost" size="sm" onClick={clearFilters} className="text-gray-500 h-9 shrink-0">
              <X size={13} />Clear
            </Button>
          )}
        </div>

        {showFilters && (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2 pt-2 border-t border-gray-100">
            {[
              { key: "status",       placeholder: "All Statuses",    options: ALL_STATUSES.map((s) => ({ value: s, label: STATUS_LABELS[s] })) },
              { key: "countryId",    placeholder: "All Countries",   options: (refData?.countries ?? []).map((c: { id: string; name: string }) => ({ value: c.id, label: c.name })) },
              { key: "sourceId",     placeholder: "All Sources",     options: (refData?.sources   ?? []).map((s: { id: string; name: string }) => ({ value: s.id, label: s.name })) },
              ...(isAdmin ? [{ key: "counsellorId", placeholder: "All Counsellors", options: counsellors.map((c) => ({ value: c.id, label: c.name })) }] : []),
              { key: "branchId",     placeholder: "All Branches",    options: (refData?.branches  ?? []).map((b: { id: string; name: string }) => ({ value: b.id, label: b.name })) },
            ].map(({ key, placeholder, options }) => (
              <Select key={key} value={filters[key as FilterKey] || "all"} onValueChange={(v) => updateParams({ [key]: v === "all" ? null : v })}>
                <SelectTrigger className="h-9 rounded-xl text-xs bg-[#F3F5FB] border-transparent"><SelectValue placeholder={placeholder} /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{placeholder}</SelectItem>
                  {options.map((o: { value: string; label: string }) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                </SelectContent>
              </Select>
            ))}
          </div>
        )}
      </div>

      {/* Table */}
      <div className="bg-white rounded-[22px] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#F0F1F6]">
                <th className="px-4 py-3 w-8">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    ref={(el) => { if (el) el.indeterminate = someSelected; }}
                    onChange={toggleSelectAll}
                    className="rounded border-gray-300 cursor-pointer"
                  />
                </th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-[#8A8FA3] whitespace-nowrap">Lead</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-[#8A8FA3]">Student</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-[#8A8FA3]">Status</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-[#8A8FA3] hidden sm:table-cell whitespace-nowrap">Follow-up</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-[#8A8FA3] hidden md:table-cell">Counsellor</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-[#8A8FA3] hidden lg:table-cell">Teacher</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-[#8A8FA3] hidden xl:table-cell">Added</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0F1F6]">
              {isLoading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i}>
                    {Array.from({ length: 9 }).map((__, j) => (
                      <td key={j} className="px-4 py-3"><Skeleton className="h-4 w-full" /></td>
                    ))}
                  </tr>
                ))
              ) : leads.length === 0 ? (
                <tr>
                  <td colSpan={9} className="text-center py-16 text-gray-400">
                    <Search size={30} className="mx-auto mb-3 opacity-30" />
                    <p className="font-medium">No leads found</p>
                    {hasFilters && <p className="text-xs mt-1">Try adjusting your filters</p>}
                  </td>
                </tr>
              ) : (
                leads.map((lead) => (
                  <tr key={lead.id} className={cn("hover:bg-[#F8F8FD] transition-colors group", selected.has(lead.id) && "bg-indigo-50/60")}>
                    {/* Checkbox */}
                    <td className="px-4 py-3 w-8">
                      <input
                        type="checkbox"
                        checked={selected.has(lead.id)}
                        onChange={() => toggleSelect(lead.id)}
                        className="rounded border-gray-300 cursor-pointer"
                      />
                    </td>
                    {/* Lead ID + Type */}
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className={cn("w-1.5 h-1.5 rounded-full flex-shrink-0 mt-0.5", TYPE_DOT[lead.leadType] ?? "bg-gray-400")} />
                        <div>
                          <span className="font-mono text-xs font-semibold text-indigo-600 bg-indigo-50 px-1.5 py-0.5 rounded-md whitespace-nowrap">
                            {lead.leadId}
                          </span>
                          <div className="mt-1">
                            <span className={cn("px-1.5 py-0.5 rounded text-[10px] font-medium", LEAD_TYPE_COLORS[lead.leadType] ?? "bg-gray-100 text-gray-600")}>
                              {LEAD_TYPE_LABELS[lead.leadType] ?? lead.leadType}
                            </span>
                          </div>
                        </div>
                      </div>
                    </td>
                    {/* Student */}
                    <td className="px-4 py-3">
                      <Link href={`/leads/${lead.id}`} className="font-semibold text-gray-900 leading-tight hover:text-indigo-700">
                        {lead.studentName}
                      </Link>
                      {lead.country && <CountryFlag country={lead.country.name} className="ml-1.5" />}
                      <div className="text-xs text-gray-400 mt-0.5">
                        <a href={`tel:${lead.phone}`} className="hover:text-indigo-600">{lead.phone}</a>
                      </div>
                    </td>
                    {/* Status */}
                    <td className="px-4 py-3"><StatusBadge status={lead.status} /></td>
                    {/* Follow-up */}
                    <td className="px-4 py-3 hidden sm:table-cell"><FollowUpCell lead={lead} /></td>
                    {/* Counsellor */}
                    <td className="px-4 py-3 hidden md:table-cell">
                      {isAdmin ? (
                        <CounsellorCell lead={lead} counsellors={counsellors} onAssign={assignCounsellor} />
                      ) : (
                        <span className="text-xs text-gray-600">{lead.assignedCounsellor?.name ?? "—"}</span>
                      )}
                    </td>
                    {/* Teacher */}
                    <td className="px-4 py-3 hidden lg:table-cell">
                      <TeacherCell lead={lead} teachers={teachers} onAssign={assignTeacher} />
                    </td>
                    {/* Date */}
                    <td className="px-4 py-3 hidden xl:table-cell text-gray-400 text-xs whitespace-nowrap">
                      {formatDate(lead.createdAt)}
                    </td>
                    {/* Log call + View */}
                    <td className="px-4 py-3">
                      {/* Call shows on the hovered row (always on touch screens); calling opens the call log */}
                      <div className="flex items-center gap-1.5 justify-end">
                        <a
                          href={`tel:${lead.phone}`}
                          onClick={() => setTimeout(() => setCallTarget(lead), 400)}
                          aria-label={`Call ${lead.studentName}`}
                          className="w-8 h-8 rounded-[10px] bg-emerald-100 text-emerald-800 flex items-center justify-center sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 transition-opacity"
                        >
                          <PhoneCall size={14} />
                        </a>
                        <Link href={`/leads/${lead.id}`} aria-label={`Open ${lead.studentName}`}
                          className="w-8 h-8 rounded-[10px] bg-[#F4F5FB] text-[#4B5065] flex items-center justify-center group-hover:bg-indigo-50 group-hover:text-[#4F46E5] transition-colors">
                          <ArrowRight size={14} />
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between px-4 py-3 border-t border-[#F0F1F6]">
          <div className="flex items-center gap-2 text-sm text-gray-500">
            <span className="hidden sm:inline">Show</span>
            <Select value={String(pageSize)} onValueChange={(v) => updateParams({ pageSize: v === "20" ? null : v })}>
              <SelectTrigger className="h-7 w-16 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                {[20, 50, 100].map((n) => <SelectItem key={n} value={String(n)}>{n}</SelectItem>)}
              </SelectContent>
            </Select>
            <span className="hidden sm:inline text-xs">
              {total === 0 ? "0" : `${((page - 1) * pageSize + 1).toLocaleString()}–${Math.min(page * pageSize, total).toLocaleString()}`} of {total.toLocaleString()}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <Button variant="outline" size="sm" className="h-7 w-7 p-0" disabled={page === 1} onClick={() => updateParams({ page: page - 1 > 1 ? String(page - 1) : null })}>
              <ChevronLeft size={14} />
            </Button>
            <span className="text-xs text-gray-600 px-2 tabular-nums">{page} / {totalPages}</span>
            <Button variant="outline" size="sm" className="h-7 w-7 p-0" disabled={page >= totalPages} onClick={() => updateParams({ page: String(page + 1) })}>
              <ChevronRight size={14} />
            </Button>
          </div>
        </div>
      </div>

      <LogCallDialog lead={callTarget} onClose={() => setCallTarget(null)} />

      {/* Bulk Action Bar */}
      {selected.size > 0 && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-[#1E1B4B] text-white rounded-2xl shadow-2xl px-4 py-3 flex items-center gap-3 animate-in slide-in-from-bottom-4">
          <CheckSquare size={15} className="text-gray-400 flex-shrink-0" />
          <span className="text-sm font-medium whitespace-nowrap">{selected.size} selected</span>
          <div className="w-px h-5 bg-gray-600" />
          {/* Change Status */}
          <select
            disabled={bulkWorking}
            defaultValue=""
            onChange={(e) => { if (e.target.value) { bulkChangeStatus(e.target.value); e.target.value = ""; } }}
            className="bg-gray-800 text-white text-xs rounded-lg px-2 py-1.5 border border-gray-700 cursor-pointer disabled:opacity-50"
          >
            <option value="" disabled>Change status…</option>
            {ALL_STATUSES.map((s) => (
              <option key={s} value={s}>{STATUS_LABELS[s] ?? s}</option>
            ))}
          </select>
          {/* Archive */}
          {isAdmin && (
            <button
              disabled={bulkWorking}
              onClick={bulkArchive}
              className="flex items-center gap-1.5 text-xs font-medium text-red-400 hover:text-red-300 disabled:opacity-50 transition-colors"
            >
              <Archive size={13} />Archive
            </button>
          )}
          <div className="w-px h-5 bg-gray-600" />
          {/* Clear */}
          <button onClick={() => setSelected(new Set())} className="text-gray-400 hover:text-white transition-colors">
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  );
}
