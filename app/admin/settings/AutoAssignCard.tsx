"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/ui/use-toast";

export default function AutoAssignCard() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const { data, isLoading } = useQuery<{ enabled: boolean }>({
    queryKey: ["setting-auto-assign"],
    queryFn: () => fetch("/api/settings/auto-assign").then((r) => r.json()),
  });

  async function toggle(enabled: boolean) {
    setSaving(true);
    try {
      const res = await fetch("/api/settings/auto-assign", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled }),
      });
      if (!res.ok) throw new Error();
      qc.setQueryData(["setting-auto-assign"], { enabled });
      toast({ title: enabled ? "Auto-assign turned on" : "Auto-assign turned off" });
    } catch {
      toast({ variant: "destructive", title: "Could not save setting" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <CardTitle className="text-base">Auto-assign leads</CardTitle>
        <Switch checked={!!data?.enabled} disabled={isLoading || saving} onCheckedChange={toggle} />
      </CardHeader>
      <CardContent className="text-sm text-gray-500">
        New study-abroad leads without a counsellor go to the active counsellor with the fewest open leads.
        Use <b>Unassigned → Auto-assign all</b> on the Leads page for existing ones.
      </CardContent>
    </Card>
  );
}
