import Link from "next/link";
import { cn } from "@/lib/utils";
import { LucideIcon } from "lucide-react";

interface KPICardProps {
  title: string;
  value: number | string;
  icon: LucideIcon;
  /** Tints the icon only; the number always stays in ink so cards read as one set. */
  color?: "blue" | "green" | "amber" | "red" | "purple" | "teal";
  subtitle?: string;
  /** Makes the card a link, e.g. to a pre-filtered lead list */
  href?: string;
  /** The one indigo card that leads a row of figures. Use once per row. */
  hero?: boolean;
  /** Small change pill, e.g. { label: "+12%", tone: "up" } */
  delta?: { label: string; tone: "up" | "down" | "neutral" };
}

const iconTint = {
  blue:   "bg-indigo-50 text-indigo-600",
  green:  "bg-emerald-50 text-emerald-600",
  amber:  "bg-amber-50 text-amber-600",
  red:    "bg-rose-50 text-rose-600",
  purple: "bg-violet-50 text-violet-600",
  teal:   "bg-sky-50 text-sky-600",
};

const deltaTone = {
  up: "bg-emerald-100 text-emerald-800",
  down: "bg-rose-100 text-rose-800",
  neutral: "bg-[#F1F2F6] text-[#4B5065]",
};

export default function KPICard({ title, value, icon: Icon, color = "blue", subtitle, href, hero, delta }: KPICardProps) {
  const card = (
    <div className={cn(
      "rounded-[22px] p-5 h-full flex flex-col transition-shadow",
      hero
        ? "bg-gradient-to-br from-[#4F46E5] to-[#2563EB] text-white shadow-[0_18px_40px_-18px_rgba(79,70,229,0.8)]"
        : "bg-white text-[#14162B] hover:shadow-[0_12px_30px_-18px_rgba(20,22,43,0.35)]",
    )}>
      <div className="flex items-center justify-between gap-2">
        <span className={cn("w-11 h-11 rounded-2xl flex items-center justify-center", hero ? "bg-white text-[#4F46E5]" : iconTint[color])}>
          <Icon size={19} />
        </span>
        {delta && (
          <span className={cn("text-xs font-bold px-2 py-0.5 rounded-full whitespace-nowrap", hero ? "bg-white/20 text-white" : deltaTone[delta.tone])}>
            {delta.label}
          </span>
        )}
      </div>
      <p className={cn("mt-5 text-sm", hero ? "text-indigo-100" : "text-[#6B7085]")}>{title}</p>
      <p className="mt-0.5 text-[28px] leading-tight font-extrabold tracking-tight tabular-nums">
        {typeof value === "number" ? value.toLocaleString() : value}
      </p>
      {subtitle && <p className={cn("mt-1 text-xs", hero ? "text-indigo-100" : "text-[#6B7085]")}>{subtitle}</p>}
    </div>
  );
  return href ? <Link href={href} className="block h-full rounded-[22px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#4F46E5]">{card}</Link> : card;
}
