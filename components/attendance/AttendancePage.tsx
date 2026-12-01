"use client";

import { Suspense } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import AttendanceClient from "@/components/attendance/AttendanceClient";
import AttendanceHistoryClient from "@/components/attendance/AttendanceHistoryClient";

/**
 * Shared Attendance page (admin / reception / teacher): mark classes, or review monthly history.
 * The tab lives in the URL (?tab=history) and both tabs share ?shiftId, so History can link
 * straight to the marking sheet for a past day.
 */
export default function AttendancePage({ stickyTop }: { stickyTop?: string }) {
  return (
    <div className="space-y-4">
      <h1 className="text-[28px] sm:text-[30px] leading-tight font-extrabold tracking-tight text-[#14162B]">Attendance</h1>
      <Suspense fallback={<Skeleton className="h-64 rounded-2xl" />}>
        <AttendanceTabs stickyTop={stickyTop} />
      </Suspense>
    </div>
  );
}

function AttendanceTabs({ stickyTop }: { stickyTop?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const tab = sp.get("tab") === "history" ? "history" : "mark";

  function setTab(t: string) {
    const p = new URLSearchParams(sp.toString());
    if (t === "history") { p.set("tab", "history"); p.delete("date"); } else { p.delete("tab"); p.delete("month"); }
    const q = p.toString();
    router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
  }

  return (
    <Tabs value={tab} onValueChange={setTab}>
      <TabsList>
        <TabsTrigger value="mark">Mark</TabsTrigger>
        <TabsTrigger value="history">History</TabsTrigger>
      </TabsList>
      <TabsContent value="mark" className="mt-4"><AttendanceClient stickyTop={stickyTop} /></TabsContent>
      <TabsContent value="history" className="mt-4"><AttendanceHistoryClient /></TabsContent>
    </Tabs>
  );
}
