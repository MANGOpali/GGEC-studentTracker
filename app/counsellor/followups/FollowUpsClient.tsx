"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import Link from "next/link";
import { AlertCircle, Calendar, Search, CheckCircle2 } from "lucide-react";
import StatusBadge from "@/components/leads/StatusBadge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { formatDateTime } from "@/lib/utils";
import { cn } from "@/lib/utils";
import { useToast } from "@/components/ui/use-toast";

interface Lead {
  id: string;
  leadId: string;
  studentName: string;
  phone: string;
  status: string;
  nextFollowUpAt: string | null;
  country: { id: string; name: string } | null;
}

export default function FollowUpsClient() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [dialogLead, setDialogLead] = useState<Lead | null>(null);
  const [doneNote, setDoneNote] = useState("");
  const [nextDate, setNextDate] = useState("");
  const [saving, setSaving] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["counsellor-followups"],
    queryFn: () => fetch("/api/leads?hasFollowup=1&pageSize=300").then((r) => r.json()),
    staleTime: 30_000,
  });

  const allLeads: Lead[] = data?.data ?? [];
  const q = search.toLowerCase();
  const leads = q
    ? allLeads.filter((l) =>
        l.studentName.toLowerCase().includes(q) ||
        l.phone.includes(q) ||
        l.leadId.toLowerCase().includes(q)
      )
    : allLeads;

  const now = new Date();
  const todayStart = new Date(now); todayStart.setHours(0, 0, 0, 0);
  const todayEnd   = new Date(now); todayEnd.setHours(23, 59, 59, 999);

  const overdue  = leads.filter((l) => l.nextFollowUpAt && new Date(l.nextFollowUpAt) < todayStart);
  const dueToday = leads.filter((l) => l.nextFollowUpAt && new Date(l.nextFollowUpAt) >= todayStart && new Date(l.nextFollowUpAt) <= todayEnd);
  const upcoming = leads.filter((l) => l.nextFollowUpAt && new Date(l.nextFollowUpAt) > todayEnd);

  function openDoneDialog(lead: Lead) {
    setDialogLead(lead);
    setDoneNote("");
    setNextDate("");
  }

  async function saveFollowUp() {
    if (!dialogLead) return;
    setSaving(true);
    try {
      const body: Record<string, string> = {
        lastContactedAt: new Date().toISOString(),
        nextFollowUpAt: nextDate ? new Date(nextDate).toISOString() : "",
      };
      if (doneNote.trim()) body.followUpNotes = doneNote.trim();

      const res = await fetch(`/api/leads/${dialogLead.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (res.ok) {
        queryClient.invalidateQueries({ queryKey: ["counsellor-followups"] });
        setDialogLead(null);
        toast({
          title: "Follow-up logged",
          description: nextDate ? "Next follow-up scheduled" : "Follow-up cleared",
        });
      } else {
        const j = await res.json();
        toast({ variant: "destructive", title: "Error", description: j.error || "Failed to save" });
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Follow-ups</h1>
          <p className="text-sm text-gray-500 mt-0.5">Your scheduled follow-ups</p>
        </div>
        <div className="relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <Input
            className="pl-8 h-9 w-48 text-sm"
            placeholder="Search student…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      <Tabs defaultValue={overdue.length > 0 ? "overdue" : "today"}>
        <TabsList className="mb-5">
          <TabsTrigger value="overdue" className="gap-2">
            Overdue
            {!isLoading && overdue.length > 0 && (
              <span className="bg-red-500 text-white rounded-full px-1.5 py-0.5 text-[10px] font-bold">{overdue.length}</span>
            )}
          </TabsTrigger>
          <TabsTrigger value="today" className="gap-2">
            Today
            {!isLoading && dueToday.length > 0 && (
              <span className="bg-amber-500 text-white rounded-full px-1.5 py-0.5 text-[10px] font-bold">{dueToday.length}</span>
            )}
          </TabsTrigger>
          <TabsTrigger value="upcoming" className="gap-2">
            Upcoming
            {!isLoading && upcoming.length > 0 && (
              <span className="bg-blue-500 text-white rounded-full px-1.5 py-0.5 text-[10px] font-bold">{upcoming.length}</span>
            )}
          </TabsTrigger>
        </TabsList>

        {isLoading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => <Skeleton key={i} className="h-16 rounded-xl" />)}
          </div>
        ) : (
          <>
            <TabsContent value="overdue">
              <LeadList leads={overdue} urgent emptyMsg="No overdue follow-ups" onDone={openDoneDialog} />
            </TabsContent>
            <TabsContent value="today">
              <LeadList leads={dueToday} emptyMsg="No follow-ups due today" onDone={openDoneDialog} />
            </TabsContent>
            <TabsContent value="upcoming">
              <LeadList leads={upcoming} emptyMsg="No upcoming follow-ups" onDone={openDoneDialog} />
            </TabsContent>
          </>
        )}
      </Tabs>

      <Dialog open={!!dialogLead} onOpenChange={(open) => { if (!open) setDialogLead(null); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Log follow-up</DialogTitle>
          </DialogHeader>
          {dialogLead && (
            <div className="space-y-4 pt-1">
              <p className="text-sm text-gray-500">
                <span className="font-medium text-gray-800">{dialogLead.studentName}</span>
                {" · "}
                <span className="font-mono text-xs">{dialogLead.leadId}</span>
              </p>
              <div className="space-y-1.5">
                <Label>Notes <span className="text-gray-400 font-normal">(optional)</span></Label>
                <Textarea
                  rows={3}
                  placeholder="What happened in the call?"
                  value={doneNote}
                  onChange={(e) => setDoneNote(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Next follow-up <span className="text-gray-400 font-normal">(leave blank to clear)</span></Label>
                <Input
                  type="datetime-local"
                  value={nextDate}
                  onChange={(e) => setNextDate(e.target.value)}
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogLead(null)}>Cancel</Button>
            <Button onClick={saveFollowUp} disabled={saving}>
              <CheckCircle2 size={15} className="mr-1.5" />
              {saving ? "Saving…" : "Done"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function LeadList({ leads, urgent = false, emptyMsg, onDone }: {
  leads: Lead[];
  urgent?: boolean;
  emptyMsg: string;
  onDone: (lead: Lead) => void;
}) {
  if (leads.length === 0) {
    return (
      <div className="text-center py-14 text-gray-400">
        <Calendar size={32} className="mx-auto mb-2 opacity-20" />
        <p className="text-sm">{emptyMsg}</p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {leads.map((lead) => (
        <div
          key={lead.id}
          className={cn(
            "flex items-center justify-between px-4 py-3.5 rounded-xl border transition-colors",
            urgent ? "border-red-200 bg-red-50" : "border-gray-200 bg-white"
          )}
        >
          <Link
            href={`/leads/${lead.id}`}
            className="flex items-center gap-3 min-w-0 flex-1 hover:opacity-80 transition-opacity"
          >
            {urgent
              ? <AlertCircle size={16} className="text-red-500 flex-shrink-0" />
              : <Calendar size={16} className="text-blue-400 flex-shrink-0" />}
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <p className="font-medium text-gray-900 text-sm">{lead.studentName}</p>
                <span className="font-mono text-[10px] text-gray-400">{lead.leadId}</span>
              </div>
              <p className="text-xs text-gray-500 mt-0.5">
                {lead.phone}{lead.country && <> · {lead.country.name}</>}
              </p>
            </div>
          </Link>
          <div className="flex items-center gap-3 flex-shrink-0 ml-3">
            <div className="text-right">
              <StatusBadge status={lead.status} />
              <p className={cn("text-xs mt-1 font-medium", urgent ? "text-red-600" : "text-gray-400")}>
                {formatDateTime(lead.nextFollowUpAt)}
              </p>
            </div>
            <Button
              size="sm"
              variant="outline"
              className="h-8 px-3 text-xs text-green-700 border-green-200 bg-green-50 hover:bg-green-100 hover:border-green-300"
              onClick={() => onDone(lead)}
            >
              <CheckCircle2 size={13} className="mr-1" />
              Done
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
}
