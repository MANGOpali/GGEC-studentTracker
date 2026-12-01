"use client";

import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Phone } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/use-toast";
import FollowUpPicker, { followUpInDays } from "@/components/leads/FollowUpPicker";
import { CALL_OUTCOMES, type CallOutcome } from "@/lib/callOutcomes";
import { cn } from "@/lib/utils";

export interface CallTarget { id: string; studentName: string; phone: string }

/**
 * One-tap call logging. Picking an outcome pre-fills a sensible next follow-up
 * (tomorrow for "No answer", 3 days for "Answered"), which the user can change.
 */
export default function LogCallDialog({
  lead,
  onClose,
}: {
  lead: CallTarget | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [outcome, setOutcome] = useState<CallOutcome | null>(null);
  const [note, setNote] = useState("");
  const [followUp, setFollowUp] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (lead) { setOutcome(null); setNote(""); setFollowUp(""); }
  }, [lead]);

  function pick(o: (typeof CALL_OUTCOMES)[number]) {
    setOutcome(o.key);
    setFollowUp(o.followUpDays > 0 ? followUpInDays(o.followUpDays) : "");
  }

  const needsFollowUp = outcome !== null && outcome !== "WRONG_NUMBER";

  async function save() {
    if (!lead || !outcome) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/leads/${lead.id}/call`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          outcome,
          note: note.trim() || undefined,
          nextFollowUpAt: followUp ? new Date(followUp).toISOString() : undefined,
        }),
      });
      if (!res.ok) throw new Error();
      toast({ title: "Call logged", description: followUp ? "Next follow-up scheduled" : undefined });
      qc.invalidateQueries({ queryKey: ["leads"] });
      qc.invalidateQueries({ queryKey: ["lead"] });
      qc.invalidateQueries({ queryKey: ["students"] });
      qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
      qc.invalidateQueries({ queryKey: ["followups"] });
      qc.invalidateQueries({ queryKey: ["counsellor-dashboard"] });
      onClose();
    } catch {
      toast({ variant: "destructive", title: "Could not log the call" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={!!lead} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Phone size={16} className="text-green-600" />Log call — {lead?.studentName}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <a href={lead ? `tel:${lead.phone}` : undefined} className="text-sm text-blue-600 hover:underline">{lead?.phone}</a>

          <div className="space-y-1.5">
            <Label>How did it go?</Label>
            <div className="grid grid-cols-2 gap-2">
              {CALL_OUTCOMES.map((o) => (
                <button
                  key={o.key}
                  type="button"
                  onClick={() => pick(o)}
                  className={cn(
                    "px-3 py-2 rounded-lg border text-sm font-medium text-left transition-colors",
                    outcome === o.key
                      ? o.key === "ANSWERED" ? "bg-green-600 text-white border-green-600" : "bg-gray-800 text-white border-gray-800"
                      : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50",
                  )}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>

          {outcome && (
            <>
              <div className="space-y-1.5">
                <Label>Note {outcome === "ANSWERED" ? "(what was discussed)" : "(optional)"}</Label>
                <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} placeholder="e.g. Interested in UK, Sept intake. Will send transcripts." />
              </div>
              <div className="space-y-1.5">
                <Label>Next follow-up {needsFollowUp && <span className="text-amber-600">(required)</span>}</Label>
                <FollowUpPicker value={followUp} onChange={setFollowUp} required={needsFollowUp} />
              </div>
            </>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={saving || !outcome || (needsFollowUp && !followUp)}>
            {saving ? "Saving…" : "Log call"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
