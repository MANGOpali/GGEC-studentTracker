"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { differenceInCalendarDays } from "date-fns";
import { AlertCircle, Calendar, Search, CalendarClock, Phone, PhoneCall, MessageCircle, X } from "lucide-react";
import StatusBadge from "@/components/leads/StatusBadge";
import LogCallDialog, { type CallTarget } from "@/components/leads/LogCallDialog";
import FollowUpPicker from "@/components/leads/FollowUpPicker";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { cn, formatDateTime, LEAD_TYPE_LABELS } from "@/lib/utils";
import CountryFlag from "@/components/ui/CountryFlag";
import { useToast } from "@/components/ui/use-toast";
import { MESSAGE_TEMPLATES, whatsappLink } from "@/lib/messageTemplates";

interface Lead {
  id: string;
  leadId: string;
  studentName: string;
  phone: string;
  status: string;
  leadType: string;
  nextFollowUpAt: string | null;
  lastContactedAt: string | null;
  country: { id: string; name: string } | null;
  assignedCounsellor: { id: string; name: string } | null;
}
type Page = { data: Lead[]; total: number; page: number; totalPages: number };

const TABS = [
  { key: "overdue",  label: "Overdue",  param: "stage=overdue",      badge: "bg-red-500" },
  { key: "today",    label: "Today",    param: "stage=due_today",    badge: "bg-amber-500" },
  { key: "upcoming", label: "Upcoming", param: "followUp=upcoming",  badge: "bg-blue-500" },
] as const;
type TabKey = (typeof TABS)[number]["key"];
const PAGE_SIZE = 50;

interface Props {
  showCounsellorFilter?: boolean;
}

/** Follow-ups (admin / reception / counsellor): overdue, today and upcoming, each loaded from the server. */
export default function FollowUpsClient(props: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-64 rounded-2xl" />}>
      <FollowUps {...props} />
    </Suspense>
  );
}

function FollowUps({ showCounsellorFilter = false }: Props) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const tabParam = sp.get("tab") as TabKey | null;
  const counsellorId = sp.get("counsellorId") || "";
  const urlSearch = sp.get("search") || "";

  const [search, setSearch] = useState(urlSearch);
  const [callTarget, setCallTarget] = useState<CallTarget | null>(null);
  const [rescheduleLead, setRescheduleLead] = useState<Lead | null>(null);
  const [note, setNote] = useState("");
  const [nextDate, setNextDate] = useState("");
  const [saving, setSaving] = useState(false);

  function setParams(patch: Record<string, string | null>) {
    const p = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(patch)) { if (v) p.set(k, v); else p.delete(k); }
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

  const base = new URLSearchParams({ pageSize: String(PAGE_SIZE) });
  if (counsellorId) base.set("counsellorId", counsellorId);
  if (urlSearch) base.set("search", urlSearch);

  // One paged query per tab, all loaded together so the tab badges show real totals
  const queries = {
    overdue: useTabQuery("overdue", base, counsellorId, urlSearch),
    today: useTabQuery("today", base, counsellorId, urlSearch),
    upcoming: useTabQuery("upcoming", base, counsellorId, urlSearch),
  };
  const totals = Object.fromEntries(TABS.map((t) => [t.key, queries[t.key].data?.pages[0]?.total])) as Record<TabKey, number | undefined>;
  const tab: TabKey = tabParam && TABS.some((t) => t.key === tabParam) ? tabParam
    : totals.overdue ? "overdue" : "today";
  const q = queries[tab];
  const leads = q.data?.pages.flatMap((p) => p.data) ?? [];

  const { data: refData } = useQuery({
    queryKey: ["reference"],
    queryFn: () => fetch("/api/reference").then((r) => r.json()),
    staleTime: 10 * 60_000,
    enabled: showCounsellorFilter,
  });
  const { data: me } = useQuery({ queryKey: ["me"], queryFn: () => fetch("/api/auth/me").then((r) => r.json()), staleTime: 5 * 60_000 });
  const counsellors: { id: string; name: string }[] = refData?.counsellors ?? [];

  function missedCall(l: Lead) {
    const t = MESSAGE_TEMPLATES.find((m) => m.key === "missed_call")!;
    const text = t.build({
      studentName: l.studentName, staffName: me?.user?.name ?? "Global Gate", leadType: l.leadType,
      programme: l.leadType === "STUDY_ABROAD" ? (l.country ? `study in ${l.country.name}` : "studying abroad") : (LEAD_TYPE_LABELS[l.leadType] ?? "your enquiry"),
    });
    window.open(whatsappLink(l.phone, text), "_blank", "noopener,noreferrer");
    fetch(`/api/leads/${l.id}/message`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ template: "missed_call" }) }).catch(() => {});
  }

  async function saveReschedule() {
    if (!rescheduleLead) return;
    setSaving(true);
    try {
      const body: Record<string, string> = {
        lastContactedAt: new Date().toISOString(),
        nextFollowUpAt: nextDate ? new Date(nextDate).toISOString() : "",
      };
      if (note.trim()) body.followUpNotes = note.trim();
      const res = await fetch(`/api/leads/${rescheduleLead.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      if (res.ok) {
        qc.invalidateQueries({ queryKey: ["followups"] });
        qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
        qc.invalidateQueries({ queryKey: ["counsellor-dashboard"] });
        setRescheduleLead(null);
        toast({ title: nextDate ? "Follow-up rescheduled" : "Follow-up cleared" });
      } else {
        const j = await res.json().catch(() => ({}));
        toast({ variant: "destructive", title: "Error", description: j.error || "Failed to save" });
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Follow-ups</h1>
          <p className="text-sm text-gray-500 mt-0.5">Work through overdue first, then today&apos;s calls</p>
        </div>
        <div className="flex items-center gap-2 w-full sm:w-auto">
          {showCounsellorFilter && (
            <Select value={counsellorId || "all"} onValueChange={(v) => setParams({ counsellorId: v === "all" ? null : v })}>
              <SelectTrigger className="w-44 h-9 text-sm"><SelectValue placeholder="All counsellors" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All counsellors</SelectItem>
                {counsellors.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
          <div className="relative flex-1 sm:flex-none">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <Input className="pl-8 h-9 sm:w-56 text-sm" placeholder="Search name, phone, ID…" value={search} onChange={(e) => setSearch(e.target.value)} />
            {search && <button onClick={() => setSearch("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400"><X size={13} /></button>}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-gray-200">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setParams({ tab: t.key })}
            className={cn(
              "flex items-center gap-1.5 px-3 py-2 text-sm font-medium border-b-2 -mb-px transition-colors",
              tab === t.key ? "border-blue-600 text-blue-700" : "border-transparent text-gray-500 hover:text-gray-800",
            )}
          >
            {t.label}
            {totals[t.key] !== undefined && totals[t.key]! > 0 && (
              <span className={cn("text-white rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums", t.badge)}>{totals[t.key]}</span>
            )}
          </button>
        ))}
      </div>

      {q.isLoading ? (
        <div className="space-y-2">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-16 rounded-xl" />)}</div>
      ) : leads.length === 0 ? (
        <div className="text-center py-14 text-gray-400">
          <Calendar size={32} className="mx-auto mb-2 opacity-20" />
          <p className="text-sm">
            {urlSearch ? "No follow-ups match your search" : tab === "overdue" ? "No overdue follow-ups 🎉" : tab === "today" ? "Nothing due today" : "No upcoming follow-ups"}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {leads.map((lead) => (
            <FollowUpRow
              key={lead.id}
              lead={lead}
              urgent={tab === "overdue"}
              showCounsellor={showCounsellorFilter}
              onLog={() => setCallTarget(lead)}
              onWhatsApp={() => missedCall(lead)}
              onReschedule={() => { setRescheduleLead(lead); setNote(""); setNextDate(""); }}
            />
          ))}
          {q.hasNextPage && (
            <div className="text-center pt-2">
              <Button variant="outline" size="sm" onClick={() => q.fetchNextPage()} disabled={q.isFetchingNextPage}>
                {q.isFetchingNextPage ? "Loading…" : `Load more (${(totals[tab] ?? 0) - leads.length} more)`}
              </Button>
            </div>
          )}
        </div>
      )}

      <LogCallDialog lead={callTarget} onClose={() => setCallTarget(null)} />

      <Dialog open={!!rescheduleLead} onOpenChange={(open) => { if (!open) setRescheduleLead(null); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Reschedule follow-up</DialogTitle></DialogHeader>
          {rescheduleLead && (
            <div className="space-y-4 pt-1">
              <p className="text-sm text-gray-500">
                <span className="font-medium text-gray-800">{rescheduleLead.studentName}</span>{" · "}
                <span className="font-mono text-xs">{rescheduleLead.leadId}</span>
              </p>
              <div className="space-y-1.5">
                <Label>Note <span className="text-gray-400 font-normal">(optional)</span></Label>
                <Textarea rows={3} placeholder="Why it's moving, what to discuss next…" value={note} onChange={(e) => setNote(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Next follow-up <span className="text-gray-400 font-normal">(leave blank to clear)</span></Label>
                <FollowUpPicker value={nextDate} onChange={setNextDate} />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setRescheduleLead(null)}>Cancel</Button>
            <Button onClick={saveReschedule} disabled={saving}>{saving ? "Saving…" : nextDate ? "Reschedule" : "Clear follow-up"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function useTabQuery(tab: TabKey, base: URLSearchParams, counsellorId: string, search: string) {
  const param = TABS.find((t) => t.key === tab)!.param;
  return useInfiniteQuery<Page>({
    queryKey: ["followups", tab, counsellorId, search],
    queryFn: ({ pageParam }) => fetch(`/api/leads?${base}&${param}&page=${pageParam}`).then((r) => r.json()),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
    staleTime: 30_000,
    placeholderData: (prev) => prev,
  });
}

function FollowUpRow({ lead, urgent, showCounsellor, onLog, onWhatsApp, onReschedule }: {
  lead: Lead; urgent: boolean; showCounsellor: boolean;
  onLog: () => void; onWhatsApp: () => void; onReschedule: () => void;
}) {
  const days = lead.nextFollowUpAt ? differenceInCalendarDays(new Date(), new Date(lead.nextFollowUpAt)) : 0;
  return (
    <div className={cn(
      "flex flex-col sm:flex-row sm:items-center gap-2 px-4 py-3 rounded-xl border transition-colors",
      urgent ? "border-red-200 bg-red-50/60" : "border-gray-200 bg-white",
    )}>
      <Link href={`/leads/${lead.id}`} className="flex items-center gap-3 min-w-0 flex-1 hover:opacity-80">
        {urgent ? <AlertCircle size={16} className="text-red-500 flex-shrink-0" /> : <Calendar size={16} className="text-blue-400 flex-shrink-0" />}
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="font-medium text-gray-900 text-sm">{lead.studentName}</p>
            {lead.country && <CountryFlag country={lead.country.name} />}
            <span className="font-mono text-[10px] text-gray-400">{lead.leadId}</span>
            <StatusBadge status={lead.status} />
          </div>
          <p className="text-xs text-gray-500 mt-0.5 truncate">
            {lead.phone}
            {showCounsellor && lead.assignedCounsellor && <> · <span className="text-blue-600">{lead.assignedCounsellor.name}</span></>}
            {" · "}{lead.lastContactedAt ? `last contact ${formatDateTime(lead.lastContactedAt)}` : "never contacted"}
          </p>
        </div>
      </Link>
      <div className="flex items-center gap-1.5 flex-shrink-0 sm:ml-3">
        <span className={cn("text-xs font-medium mr-1 whitespace-nowrap", urgent ? "text-red-600" : "text-gray-500")}>
          {urgent && days > 0 ? `${days}d overdue` : formatDateTime(lead.nextFollowUpAt)}
        </span>
        <a href={`tel:${lead.phone}`} title={`Call ${lead.phone}`} className="p-1.5 rounded-lg text-green-600 hover:bg-green-100"><Phone size={14} /></a>
        <button onClick={onWhatsApp} title="WhatsApp: tried calling you" className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-100"><MessageCircle size={14} /></button>
        <button onClick={onReschedule} title="Reschedule or clear" className="p-1.5 rounded-lg text-purple-500 hover:bg-purple-100"><CalendarClock size={14} /></button>
        <Button size="sm" variant="outline" onClick={onLog}
          className="h-8 px-3 text-xs text-green-700 border-green-200 bg-green-50 hover:bg-green-100 hover:border-green-300">
          <PhoneCall size={13} className="mr-1" />Log call
        </Button>
      </div>
    </div>
  );
}
