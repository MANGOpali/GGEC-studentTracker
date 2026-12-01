"use client";

import { addDays, format, setHours, setMinutes, startOfDay } from "date-fns";
import { cn } from "@/lib/utils";

/** "yyyy-MM-ddTHH:mm" for a date N days from today at 10:00 local time */
export function followUpInDays(days: number): string {
  const d = setMinutes(setHours(startOfDay(addDays(new Date(), days)), 10), 0);
  return format(d, "yyyy-MM-dd'T'HH:mm");
}

const QUICK = [
  { label: "Tomorrow", days: 1 },
  { label: "In 3 days", days: 3 },
  { label: "Next week", days: 7 },
];

/** Quick-pick buttons plus a datetime input. Value is a datetime-local string ("" = none). */
export default function FollowUpPicker({
  value,
  onChange,
  required,
}: {
  value: string;
  onChange: (v: string) => void;
  required?: boolean;
}) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {QUICK.map((q) => {
          const v = followUpInDays(q.days);
          return (
            <button
              key={q.label}
              type="button"
              onClick={() => onChange(v)}
              className={cn(
                "px-2.5 py-1 rounded-full border text-xs font-medium transition-colors",
                value === v ? "bg-blue-600 text-white border-blue-600" : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50",
              )}
            >
              {q.label}
            </button>
          );
        })}
        {!required && (
          <button
            type="button"
            onClick={() => onChange("")}
            className={cn(
              "px-2.5 py-1 rounded-full border text-xs font-medium transition-colors",
              value === "" ? "bg-gray-700 text-white border-gray-700" : "bg-white text-gray-500 border-gray-200 hover:bg-gray-50",
            )}
          >
            No follow-up
          </button>
        )}
      </div>
      <input
        type="datetime-local"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn(
          "w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500",
          required && !value ? "border-amber-300 bg-amber-50/40" : "border-gray-200",
        )}
      />
    </div>
  );
}
