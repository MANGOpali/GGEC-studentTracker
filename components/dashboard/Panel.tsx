"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** Page title + muted line under it, with optional actions on the right. */
export function PageHeader({ title, subtitle, actions }: { title: React.ReactNode; subtitle?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
      <div className="min-w-0">
        <h1 className="text-[28px] sm:text-[30px] leading-tight font-extrabold tracking-tight text-[#14162B]">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-[#6B7085]">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2 flex-wrap">{actions}</div>}
    </div>
  );
}

/** White rounded card with a title, a hint line and an optional "see all" link. */
export function Panel({
  title, hint, action, children, className, bodyClassName, icon: Icon,
}: {
  title?: React.ReactNode;
  hint?: React.ReactNode;
  action?: { href: string; label: string };
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  icon?: LucideIcon;
}) {
  return (
    <section className={cn("bg-white rounded-[22px] p-5 sm:p-6 min-w-0", className)}>
      {(title || action) && (
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="min-w-0">
            {title && (
              <h2 className="text-[17px] font-bold text-[#14162B] flex items-center gap-2">
                {Icon && <Icon size={17} className="text-[#4F46E5]" />}{title}
              </h2>
            )}
            {hint && <p className="mt-0.5 text-[13px] text-[#6B7085]">{hint}</p>}
          </div>
          {action && <Link href={action.href} className="text-[13px] font-semibold text-[#4F46E5] hover:text-[#3730A3] whitespace-nowrap">{action.label}</Link>}
        </div>
      )}
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}

type Tone = "red" | "amber" | "indigo";
const TONE: Record<Tone, string> = {
  red: "bg-rose-50 text-rose-800 hover:bg-rose-100 [&_svg]:text-rose-600",
  amber: "bg-amber-50 text-amber-900 hover:bg-amber-100 [&_svg]:text-amber-600",
  indigo: "bg-indigo-50 text-indigo-900 hover:bg-indigo-100 [&_svg]:text-indigo-600",
};

/** Row of "needs you" links shown above the figures. Renders nothing when empty. */
export function AttentionStrip({ items }: { items: { href: string; tone: Tone; icon: LucideIcon; text: React.ReactNode; show: boolean }[] }) {
  const shown = items.filter((i) => i.show);
  if (shown.length === 0) return null;
  return (
    <div className="flex flex-col sm:flex-row gap-3 mb-5">
      {shown.map((i) => (
        <Link key={i.href} href={i.href} className={cn("flex-1 flex items-center gap-3 rounded-2xl px-4 py-3 text-sm transition-colors", TONE[i.tone])}>
          <i.icon size={17} className="flex-shrink-0" />
          <span className="min-w-0">{i.text}</span>
          <ChevronRight size={16} className="ml-auto flex-shrink-0 opacity-60" />
        </Link>
      ))}
    </div>
  );
}

const AVATAR = ["bg-rose-100 text-rose-800", "bg-indigo-100 text-indigo-800", "bg-sky-100 text-sky-800", "bg-violet-100 text-violet-800", "bg-orange-100 text-orange-800", "bg-teal-100 text-teal-800"];

/** Round initial avatar with a stable colour per name. */
export function Avatar({ name, className }: { name: string; className?: string }) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) | 0;
  return (
    <span className={cn("w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold flex-shrink-0", AVATAR[Math.abs(h) % AVATAR.length], className)}>
      {name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}

export function EmptyLine({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-[#8A8FA3] py-8 text-center">{children}</p>;
}

/** "Good morning, Rahul" in Nepal time. */
export function useGreeting() {
  const { data: me } = useQuery({ queryKey: ["me"], queryFn: () => fetch("/api/auth/me").then((r) => r.json()), staleTime: 5 * 60_000 });
  const h = Number(new Date().toLocaleString("en-GB", { hour: "numeric", hour12: false, timeZone: "Asia/Kathmandu" }));
  const part = h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  const first = (me?.user?.name as string | undefined)?.split(" ")[0];
  return first ? `${part}, ${first}` : part;
}
