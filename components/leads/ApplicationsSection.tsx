"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { GraduationCap, Plus, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/use-toast";
import { APPLICATION_STATUSES } from "@/lib/applications";
import { cn, formatDate } from "@/lib/utils";

interface Application {
  id: string;
  universityId: string | null;
  universityName: string;
  course: string | null;
  intake: string | null;
  status: string;
  appliedAt: string | null;
  decisionAt: string | null;
  notes: string | null;
  university: { id: string; name: string; country: string | null } | null;
  createdBy: { name: string };
}

const EMPTY = { universityId: "", universityName: "", course: "", intake: "", status: "PREPARING", appliedAt: "", decisionAt: "", notes: "" };
const STATUS = Object.fromEntries(APPLICATION_STATUSES.map((s) => [s.key, s]));
const toDateInput = (v: string | null) => (v ? v.slice(0, 10) : "");

/** One student usually applies to several universities — track each one's progress. */
export default function ApplicationsSection({ leadId, canEdit }: { leadId: string; canEdit: boolean }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [editing, setEditing] = useState<Application | null>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);

  const { data, isLoading } = useQuery<{ applications: Application[] }>({
    queryKey: ["applications", leadId],
    queryFn: () => fetch(`/api/leads/${leadId}/applications`).then((r) => r.json()),
    staleTime: 30_000,
  });
  const { data: uniData } = useQuery<{ universities: { id: string; name: string; country: string | null }[] }>({
    queryKey: ["universities"],
    queryFn: () => fetch("/api/universities").then((r) => r.json()),
    staleTime: 10 * 60_000,
    enabled: open,
  });
  const applications = data?.applications ?? [];
  const universities = uniData?.universities ?? [];

  function openNew() { setEditing(null); setForm(EMPTY); setOpen(true); }
  function openEdit(a: Application) {
    setEditing(a);
    setForm({
      universityId: a.universityId ?? "", universityName: a.universityName, course: a.course ?? "", intake: a.intake ?? "",
      status: a.status, appliedAt: toDateInput(a.appliedAt), decisionAt: toDateInput(a.decisionAt), notes: a.notes ?? "",
    });
    setOpen(true);
  }

  function refresh() {
    qc.invalidateQueries({ queryKey: ["applications", leadId] });
    qc.invalidateQueries({ queryKey: ["lead", leadId] });
  }

  async function save() {
    setSaving(true);
    try {
      const res = await fetch(editing ? `/api/leads/${leadId}/applications/${editing.id}` : `/api/leads/${leadId}/applications`, {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      if (!res.ok) throw new Error();
      refresh();
      setOpen(false);
      toast({ title: editing ? "Application updated" : "Application added" });
    } catch {
      toast({ variant: "destructive", title: "Could not save application" });
    } finally {
      setSaving(false);
    }
  }

  async function quickStatus(a: Application, status: string) {
    const res = await fetch(`/api/leads/${leadId}/applications/${a.id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }),
    });
    if (res.ok) refresh(); else toast({ variant: "destructive", title: "Could not update status" });
  }

  async function remove(a: Application) {
    if (!confirm(`Remove the ${a.universityName} application?`)) return;
    const res = await fetch(`/api/leads/${leadId}/applications/${a.id}`, { method: "DELETE" });
    if (res.ok) refresh();
  }

  return (
    <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
      <div className="px-5 py-3 border-b border-gray-100 flex items-center justify-between">
        <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider">University applications</span>
        {canEdit && (
          <Button size="sm" variant="outline" onClick={openNew} className="h-7 text-xs gap-1"><Plus size={12} />Add</Button>
        )}
      </div>

      {isLoading ? (
        <div className="p-5"><Skeleton className="h-20" /></div>
      ) : applications.length === 0 ? (
        <div className="text-center py-10 text-gray-400">
          <GraduationCap size={28} className="mx-auto mb-2 opacity-30" />
          <p className="text-sm">No applications yet</p>
        </div>
      ) : (
        <div className="divide-y divide-gray-50">
          {applications.map((a) => (
            <div key={a.id} className="px-5 py-3 flex flex-col sm:flex-row sm:items-center gap-2 group">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-gray-900">{a.universityName}
                  {a.university?.country && <span className="text-xs font-normal text-gray-400"> · {a.university.country}</span>}
                </p>
                <p className="text-xs text-gray-500">
                  {[a.course, a.intake].filter(Boolean).join(" · ") || "—"}
                  {a.appliedAt && <> · applied {formatDate(a.appliedAt)}</>}
                  {a.decisionAt && <> · decision {formatDate(a.decisionAt)}</>}
                </p>
                {a.notes && <p className="text-xs text-gray-400 mt-0.5 line-clamp-2">{a.notes}</p>}
              </div>
              <div className="flex items-center gap-1.5">
                {canEdit ? (
                  <select
                    value={a.status}
                    onChange={(e) => quickStatus(a, e.target.value)}
                    className={cn("text-[11px] font-semibold rounded-full px-2 py-1 border-0 cursor-pointer", STATUS[a.status]?.cls)}
                  >
                    {APPLICATION_STATUSES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                  </select>
                ) : (
                  <span className={cn("text-[11px] font-semibold rounded-full px-2 py-1", STATUS[a.status]?.cls)}>{STATUS[a.status]?.label}</span>
                )}
                {canEdit && (
                  <>
                    <button onClick={() => openEdit(a)} className="p-1 text-gray-400 hover:text-blue-600" title="Edit"><Pencil size={13} /></button>
                    <button onClick={() => remove(a)} className="p-1 text-gray-300 hover:text-red-600 opacity-0 group-hover:opacity-100" title="Remove"><Trash2 size={13} /></button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>{editing ? "Edit application" : "Add application"}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>University</Label>
              <Input
                list="uni-options"
                value={form.universityName}
                onChange={(e) => {
                  const name = e.target.value;
                  const match = universities.find((u) => u.name === name);
                  setForm((f) => ({ ...f, universityName: name, universityId: match?.id ?? "" }));
                }}
                placeholder="Start typing or pick from your university list"
              />
              <datalist id="uni-options">
                {universities.map((u) => <option key={u.id} value={u.name}>{u.country ?? ""}</option>)}
              </datalist>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5"><Label>Course</Label><Input value={form.course} onChange={(e) => setForm((f) => ({ ...f, course: e.target.value }))} /></div>
              <div className="space-y-1.5"><Label>Intake</Label><Input value={form.intake} onChange={(e) => setForm((f) => ({ ...f, intake: e.target.value }))} placeholder="e.g. Sept 2027" /></div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5 col-span-3 sm:col-span-1">
                <Label>Status</Label>
                <select value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))} className="w-full h-9 border border-gray-200 rounded-md px-2 text-sm">
                  {APPLICATION_STATUSES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                </select>
              </div>
              <div className="space-y-1.5"><Label>Applied on</Label><Input type="date" value={form.appliedAt} onChange={(e) => setForm((f) => ({ ...f, appliedAt: e.target.value }))} /></div>
              <div className="space-y-1.5"><Label>Decision on</Label><Input type="date" value={form.decisionAt} onChange={(e) => setForm((f) => ({ ...f, decisionAt: e.target.value }))} /></div>
            </div>
            <div className="space-y-1.5"><Label>Notes</Label><Textarea rows={2} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={save} disabled={saving || !form.universityName.trim()}>{saving ? "Saving…" : "Save"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
