"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Circle, Upload } from "lucide-react";
import { checklistFor } from "@/lib/checklists";
import { cn } from "@/lib/utils";
import { useToast } from "@/components/ui/use-toast";

/**
 * Progress through the documents a study-abroad file needs for its destination.
 * Uploaded documents tick their item automatically; others can be ticked by hand
 * (e.g. original seen at the desk but not scanned).
 */
export default function DocumentChecklist({
  leadId,
  countryName,
  checklist,
  canEdit,
}: {
  leadId: string;
  countryName: string | null;
  checklist: Record<string, boolean> | null;
  canEdit: boolean;
}) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [pending, setPending] = useState<string | null>(null);

  const { data } = useQuery<{ documents: { docType: string }[] }>({
    queryKey: ["documents", leadId],
    queryFn: () => fetch(`/api/leads/${leadId}/documents`).then((r) => r.json()),
    staleTime: 30_000,
  });
  const uploaded = new Set((data?.documents ?? []).map((d) => d.docType));
  const manual = checklist ?? {};
  const items = checklistFor(countryName);
  const done = items.filter((i) => uploaded.has(i) || manual[i]).length;
  const pct = Math.round((done / items.length) * 100);

  async function toggle(item: string) {
    if (!canEdit || uploaded.has(item)) return;
    setPending(item);
    try {
      const res = await fetch(`/api/leads/${leadId}/checklist`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ item, done: !manual[item] }),
      });
      if (!res.ok) throw new Error();
      await qc.invalidateQueries({ queryKey: ["lead", leadId] });
    } catch {
      toast({ variant: "destructive", title: "Could not update checklist" });
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
      <div className="px-5 py-3 border-b border-gray-100 flex items-center justify-between">
        <div>
          <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Document checklist</span>
          {countryName && <span className="text-xs text-gray-400"> · {countryName}</span>}
        </div>
        <span className={cn("text-xs font-semibold", pct === 100 ? "text-emerald-600" : "text-gray-600")}>{done}/{items.length}</span>
      </div>
      <div className="px-5 pt-3">
        <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
          <div className={cn("h-full rounded-full transition-all", pct === 100 ? "bg-emerald-500" : "bg-blue-500")} style={{ width: `${pct}%` }} />
        </div>
      </div>
      <div className="px-3 py-2 grid grid-cols-1 sm:grid-cols-2 gap-x-2">
        {items.map((item) => {
          const isUploaded = uploaded.has(item);
          const isDone = isUploaded || !!manual[item];
          return (
            <button
              key={item}
              type="button"
              onClick={() => toggle(item)}
              disabled={!canEdit || isUploaded || pending === item}
              className={cn(
                "flex items-center gap-2 px-2 py-1.5 rounded-lg text-left text-sm transition-colors",
                canEdit && !isUploaded ? "hover:bg-gray-50" : "cursor-default",
              )}
              title={isUploaded ? "Uploaded" : isDone ? "Ticked by hand — click to untick" : "Click to tick"}
            >
              {isDone
                ? <CheckCircle2 size={15} className="text-emerald-500 flex-shrink-0" />
                : <Circle size={15} className="text-gray-300 flex-shrink-0" />}
              <span className={cn("flex-1", isDone ? "text-gray-500" : "text-gray-800")}>{item}</span>
              {isUploaded && <Upload size={11} className="text-emerald-500" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
