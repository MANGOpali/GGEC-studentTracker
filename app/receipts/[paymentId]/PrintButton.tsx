"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function PrintButton() {
  return (
    <Button size="sm" onClick={() => window.print()} className="gap-1.5">
      <Printer size={14} />Print / Save PDF
    </Button>
  );
}
