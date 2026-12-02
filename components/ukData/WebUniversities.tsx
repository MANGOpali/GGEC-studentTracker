"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Plus, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/use-toast";
import { cn, formatDate } from "@/lib/utils";
import { nepalToday } from "@/lib/nepalTime";

type Level = {
  feeMin: number | null; feeMax: number | null;
  gpaMin: number | null; percentMin: number | null; mathsGpaMin: number | null;
  bachelorPercentMin: number | null; bachelor3yrPercentMin: number | null; bachelorGpaMin: number | null; threeYearAccepted: boolean | null;
  ieltsOverall: number | null; ieltsBand: number | null; pteOverall: number | null; pteBand: number | null;
  waiverAvailable: boolean | null; englishGpaMin: number | null; moi: boolean | null;
  scholarship: string | null; notes: string | null; sourceUrl: string | null;
};
type WebUni = { id?: string; name: string; city: string | null; website: string | null; sourceUrl: string; checkedAt: string; ug: Level | null; pg: Level | null };

const emptyLevel = (): Level => ({
  feeMin: null, feeMax: null, gpaMin: null, percentMin: null, mathsGpaMin: null, bachelorPercentMin: null, bachelor3yrPercentMin: null, bachelorGpaMin: null,
  threeYearAccepted: null, ieltsOverall: null, ieltsBand: null, pteOverall: null, pteBand: null, waiverAvailable: null, englishGpaMin: null,
  moi: null, scholarship: null, notes: null, sourceUrl: null,
});
const gbp = (n: number) => `£${Math.round(n).toLocaleString("en-GB")}`;

/** Admin list + form for non-partner UK universities taken from official websites */
export default function WebUniversities() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [editing, setEditing] = useState<WebUni | null>(null);
  const [saving, setSaving] = useState(false);
  const { data, isLoading } = useQuery<{ universities: (WebUni & { id: string })[] }>({
    queryKey: ["uk-web"],
    queryFn: () => fetch("/api/uk-data/web").then((r) => r.json()),
  });
  const list = data?.universities ?? [];
  const staleBefore = new Date(Date.now() - 180 * 86400000).toISOString().slice(0, 10);

  async function save() {
    if (!editing) return;
    setSaving(true);
    try {
      const { id, ...body } = editing;
      const res = await fetch(id ? `/api/uk-data/web/${id}` : "/api/uk-data/web", {
        method: id ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const d = await res.json();
      if (!res.ok) {
        const fields = d.details?.fieldErrors ? Object.keys(d.details.fieldErrors).join(", ") : "";
        toast({ variant: "destructive", title: "Could not save", description: fields ? `${d.error}: ${fields}` : d.error });
        return;
      }
      toast({ title: `${editing.name} saved` });
      setEditing(null);
      qc.invalidateQueries({ queryKey: ["uk-web"] });
      qc.invalidateQueries({ queryKey: ["assessment-data"] });
    } finally { setSaving(false); }
  }

  async function remove(u: WebUni & { id: string }) {
    if (!confirm(`Remove ${u.name} from assessments?`)) return;
    const res = await fetch(`/api/uk-data/web/${u.id}`, { method: "DELETE" });
    if (res.ok) { qc.invalidateQueries({ queryKey: ["uk-web"] }); qc.invalidateQueries({ queryKey: ["assessment-data"] }); }
  }

  const summary = (l: Level | null, ug: boolean) => {
    if (!l) return "–";
    const bits = [
      l.feeMin != null && gbp(l.feeMin),
      l.ieltsOverall != null && `IELTS ${l.ieltsOverall}`,
      ug ? (l.gpaMin != null ? `GPA ${l.gpaMin}` : l.percentMin != null ? `${l.percentMin}%` : null) : l.bachelorPercentMin != null ? `${l.bachelorPercentMin}%` : null,
    ].filter(Boolean);
    return bits.join(" · ") || "Added";
  };

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="font-bold text-gray-900">Other UK universities <span className="font-normal text-gray-500">· not partners</span></h2>
          <p className="text-xs text-gray-500">From official websites. Shown to counsellors below the partners in every intake, with the source and date checked.</p>
        </div>
        <Button size="sm" className="h-9" onClick={() => setEditing({ name: "", city: null, website: null, sourceUrl: "", checkedAt: nepalToday(), ug: emptyLevel(), pg: emptyLevel() })}>
          <Plus size={14} className="mr-1" />Add university
        </Button>
      </div>

      <div className="bg-white rounded-[22px] overflow-hidden">
        {isLoading ? <Skeleton className="h-40" /> : list.length === 0 ? (
          <p className="py-10 text-center text-sm text-gray-500">None yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-gray-500 border-b border-[#F0F1F6]">
                  <th scope="col" className="px-4 py-2.5 font-semibold">University</th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">Bachelor&apos;s</th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">Master&apos;s</th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">Checked</th>
                  <th scope="col" className="px-4 py-2.5"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {list.map((u) => (
                  <tr key={u.id} className="border-b border-[#F0F1F6] last:border-0">
                    <td className="px-4 py-2.5">
                      <p className="font-semibold text-gray-900">{u.name}</p>
                      <a href={u.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-indigo-700 inline-flex items-center gap-1 hover:underline">Source <ExternalLink size={10} /></a>
                    </td>
                    <td className="px-4 py-2.5 text-gray-700">{summary(u.ug, true)}</td>
                    <td className="px-4 py-2.5 text-gray-700">{summary(u.pg, false)}</td>
                    <td className={cn("px-4 py-2.5 whitespace-nowrap", u.checkedAt < staleBefore ? "text-amber-700 font-semibold" : "text-gray-600")}>
                      {formatDate(u.checkedAt)}{u.checkedAt < staleBefore && " · re-check"}
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
                      <button onClick={() => setEditing({ ...u, ug: u.ug ?? null, pg: u.pg ?? null })} className="p-2 rounded-lg text-gray-500 hover:bg-gray-100" aria-label={`Edit ${u.name}`}><Pencil size={14} /></button>
                      <button onClick={() => remove(u)} className="p-2 rounded-lg text-gray-500 hover:bg-rose-50 hover:text-rose-700" aria-label={`Remove ${u.name}`}><Trash2 size={14} /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {editing && (
        <Dialog open onOpenChange={(o) => { if (!o) setEditing(null); }}>
          <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
            <DialogHeader><DialogTitle>{editing.id ? `Edit ${editing.name}` : "Add a non-partner university"}</DialogTitle></DialogHeader>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Text label="Name" value={editing.name} onChange={(v) => setEditing({ ...editing, name: v ?? "" })} />
              <Text label="City" value={editing.city} onChange={(v) => setEditing({ ...editing, city: v })} />
              <Text label="Website" value={editing.website} onChange={(v) => setEditing({ ...editing, website: v })} placeholder="https://…" />
              <Text label="Source page (official)" value={editing.sourceUrl} onChange={(v) => setEditing({ ...editing, sourceUrl: v ?? "" })} placeholder="Nepal entry requirements page" />
              <label className="text-xs text-gray-500 space-y-1">
                <span>Checked on</span>
                <Input type="date" value={editing.checkedAt} onChange={(e) => setEditing({ ...editing, checkedAt: e.target.value })} className="h-9" />
              </label>
            </div>
            {(["ug", "pg"] as const).map((k) => (
              <LevelForm key={k} title={k === "ug" ? "Bachelor's (UG)" : "Master's (PG)"} ug={k === "ug"}
                value={editing[k]} onChange={(v) => setEditing({ ...editing, [k]: v })} />
            ))}
            <DialogFooter>
              <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
              <Button onClick={save} disabled={saving || !editing.name || !editing.sourceUrl}>{saving ? "Saving…" : "Save"}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}

function LevelForm({ title, ug, value, onChange }: { title: string; ug: boolean; value: Level | null; onChange: (v: Level | null) => void }) {
  if (!value) {
    return (
      <div className="rounded-xl border border-dashed border-gray-300 p-3 flex items-center justify-between">
        <span className="text-sm text-gray-500">{title}: not offered / not entered</span>
        <Button size="sm" variant="outline" onClick={() => onChange(emptyLevel())}>Add</Button>
      </div>
    );
  }
  const set = <K extends keyof Level>(k: K, v: Level[K]) => onChange({ ...value, [k]: v });
  return (
    <fieldset className="rounded-xl border border-gray-200 p-3 space-y-3">
      <legend className="px-1 text-sm font-semibold text-gray-900">{title}</legend>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <Num label="Fee from (£)" value={value.feeMin} onChange={(v) => set("feeMin", v)} />
        <Num label="Fee up to (£)" value={value.feeMax} onChange={(v) => set("feeMax", v)} />
        {ug ? (
          <>
            <Num label="12th GPA from" step="0.01" value={value.gpaMin} onChange={(v) => set("gpaMin", v)} />
            <Num label="or 12th % from" value={value.percentMin} onChange={(v) => set("percentMin", v)} />
            <Num label="Maths GPA from" step="0.1" value={value.mathsGpaMin} onChange={(v) => set("mathsGpaMin", v)} />
          </>
        ) : (
          <>
            <Num label="Bachelor's % from" value={value.bachelorPercentMin} onChange={(v) => set("bachelorPercentMin", v)} />
            <Num label="or CGPA from" step="0.01" value={value.bachelorGpaMin} onChange={(v) => set("bachelorGpaMin", v)} />
            <Num label="3-year degree % from" value={value.bachelor3yrPercentMin} onChange={(v) => set("bachelor3yrPercentMin", v)} />
            <Tri label="3-year degree accepted" value={value.threeYearAccepted} onChange={(v) => set("threeYearAccepted", v)} />
          </>
        )}
        <Num label="IELTS overall" step="0.5" value={value.ieltsOverall} onChange={(v) => set("ieltsOverall", v)} />
        <Num label="IELTS each band" step="0.5" value={value.ieltsBand} onChange={(v) => set("ieltsBand", v)} />
        <Num label="PTE overall" value={value.pteOverall} onChange={(v) => set("pteOverall", v)} />
        <Num label="PTE each band" value={value.pteBand} onChange={(v) => set("pteBand", v)} />
        <Tri label="No-IELTS route" value={value.waiverAvailable} onChange={(v) => set("waiverAvailable", v)} />
        <Num label="12th English GPA from" step="0.1" value={value.englishGpaMin} onChange={(v) => set("englishGpaMin", v)} />
        {!ug && <Tri label="MOI accepted" value={value.moi} onChange={(v) => set("moi", v)} />}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <Text label="Scholarship" value={value.scholarship} onChange={(v) => set("scholarship", v)} />
        <Text label="Source for this level (if different)" value={value.sourceUrl} onChange={(v) => set("sourceUrl", v)} />
      </div>
      <label className="text-xs text-gray-500 space-y-1 block">
        <span>Notes for counsellors</span>
        <textarea value={value.notes ?? ""} onChange={(e) => set("notes", e.target.value || null)} rows={2}
          className="w-full rounded-md border border-input px-3 py-2 text-sm text-gray-900" />
      </label>
      <div className="text-right"><Button size="sm" variant="ghost" onClick={() => onChange(null)}>Remove {title}</Button></div>
    </fieldset>
  );
}

function Num({ label, value, onChange, step = "1" }: { label: string; value: number | null; onChange: (v: number | null) => void; step?: string }) {
  return (
    <label className="text-xs text-gray-500 space-y-1">
      <span>{label}</span>
      <Input type="number" step={step} value={value ?? ""} className="h-9" onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))} />
    </label>
  );
}
function Text({ label, value, onChange, placeholder }: { label: string; value: string | null; onChange: (v: string | null) => void; placeholder?: string }) {
  return (
    <label className="text-xs text-gray-500 space-y-1">
      <span>{label}</span>
      <Input value={value ?? ""} placeholder={placeholder} className="h-9" onChange={(e) => onChange(e.target.value || null)} />
    </label>
  );
}
function Tri({ label, value, onChange }: { label: string; value: boolean | null; onChange: (v: boolean | null) => void }) {
  return (
    <label className="text-xs text-gray-500 space-y-1">
      <span>{label}</span>
      <select value={value === true ? "yes" : value === false ? "no" : ""} onChange={(e) => onChange(e.target.value === "yes" ? true : e.target.value === "no" ? false : null)}
        className="w-full h-9 rounded-md border border-input bg-white px-2 text-sm text-gray-900">
        <option value="">Not stated</option><option value="yes">Yes</option><option value="no">No</option>
      </select>
    </label>
  );
}
