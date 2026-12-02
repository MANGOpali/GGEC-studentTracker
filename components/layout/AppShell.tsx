"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  LayoutDashboard, Users, BarChart3, Settings, LogOut, Menu, X, Clock, ClipboardList,
  Calendar, Library, ChevronLeft, ChevronRight, GraduationCap, Wallet, FileText, Plus,
  Upload, UserCog, ChevronDown, Landmark, ClipboardCheck, type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { nepalToday } from "@/lib/nepalTime";
import NotificationBell from "./NotificationBell";

export type ShellRole = "ADMIN" | "COUNSELLOR" | "RECEPTIONIST" | "TEACHER";
type NavItem = { href: string; label: string; icon: LucideIcon; badge?: "overdue" };
type NavGroup = { label: string; items: NavItem[] };

/** One menu per role. "Add lead" is not here: it lives once, in the top bar. */
const NAV: Record<ShellRole, NavGroup[]> = {
  ADMIN: [
    { label: "Menu", items: [
      { href: "/admin/dashboard", label: "Dashboard", icon: LayoutDashboard },
      { href: "/admin/leads", label: "Leads", icon: Users },
      { href: "/admin/followups", label: "Follow-ups", icon: Calendar, badge: "overdue" },
      { href: "/admin/applications", label: "Applications", icon: FileText },
    ] },
    { label: "Students", items: [
      { href: "/admin/students", label: "Students", icon: GraduationCap },
      { href: "/admin/attendance", label: "Attendance", icon: ClipboardList },
      { href: "/admin/fees", label: "Fees", icon: Wallet },
    ] },
    { label: "Manage", items: [
      { href: "/admin/users", label: "Team", icon: UserCog },
      { href: "/admin/shifts", label: "Shifts", icon: Clock },
      { href: "/admin/reports", label: "Reports", icon: BarChart3 },
    ] },
    { label: "Tools", items: [
      { href: "/admin/assessment", label: "Profile assessment", icon: ClipboardCheck },
      { href: "/admin/resources", label: "Resources", icon: Library },
      { href: "/admin/university-data", label: "University data", icon: Landmark },
      { href: "/admin/import", label: "Import", icon: Upload },
      { href: "/admin/settings", label: "Settings", icon: Settings },
    ] },
  ],
  COUNSELLOR: [
    { label: "Menu", items: [
      { href: "/counsellor/dashboard", label: "Dashboard", icon: LayoutDashboard },
      { href: "/counsellor/leads", label: "My leads", icon: Users },
      { href: "/counsellor/followups", label: "Follow-ups", icon: Calendar, badge: "overdue" },
      { href: "/counsellor/applications", label: "Applications", icon: FileText },
    ] },
    { label: "Tools", items: [
      { href: "/counsellor/assessment", label: "Profile assessment", icon: ClipboardCheck },
      { href: "/counsellor/resources", label: "Resources", icon: Library },
    ] },
  ],
  RECEPTIONIST: [
    { label: "Menu", items: [
      { href: "/reception/dashboard", label: "Dashboard", icon: LayoutDashboard },
      { href: "/reception/leads", label: "Leads", icon: Users },
      { href: "/reception/followups", label: "Follow-ups", icon: Calendar, badge: "overdue" },
    ] },
    { label: "Students", items: [
      { href: "/reception/students", label: "Students", icon: GraduationCap },
      { href: "/reception/attendance", label: "Attendance", icon: ClipboardList },
      { href: "/reception/fees", label: "Fees", icon: Wallet },
    ] },
  ],
  TEACHER: [
    { label: "Menu", items: [
      { href: "/teacher/dashboard", label: "Dashboard", icon: LayoutDashboard },
      { href: "/teacher/students", label: "My students", icon: GraduationCap },
      { href: "/teacher/attendance", label: "Attendance", icon: ClipboardList },
    ] },
  ],
};

const ROLE_LABEL: Record<ShellRole, string> = { ADMIN: "Admin", COUNSELLOR: "Counsellor", RECEPTIONIST: "Reception", TEACHER: "Teacher" };
const ADD_LEAD: Record<ShellRole, string> = { ADMIN: "/leads/new", COUNSELLOR: "/leads/new", RECEPTIONIST: "/leads/new", TEACHER: "/teacher/leads/new" };
const FOLLOWUPS: Record<ShellRole, string> = { ADMIN: "/admin/followups", COUNSELLOR: "/counsellor/followups", RECEPTIONIST: "/reception/followups", TEACHER: "/teacher/attendance" };
const HOME: Record<ShellRole, string> = { ADMIN: "/admin/dashboard", COUNSELLOR: "/counsellor/dashboard", RECEPTIONIST: "/reception/dashboard", TEACHER: "/teacher/dashboard" };

function todayLabel() {
  const [y, m, d] = nepalToday().split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

export default function AppShell({
  role,
  user,
  children,
}: {
  role: ShellRole;
  user: { name: string; email: string };
  children: React.ReactNode;
}) {
  const groups = NAV[role];
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Overdue follow-ups power the menu badge and the nudge card. Own key under the same prefix:
  // invalidating ["dashboard-stats"] refreshes it too, but the page's query never starts out
  // pre-filled by the layout (which caused hydration mismatches when the layout's fetch won the race).
  const { data: stats } = useQuery<{ overdueFollowUps?: number; followUpsDueToday?: number }>({
    queryKey: ["dashboard-stats", "shell"],
    queryFn: () => fetch("/api/dashboard/stats").then((r) => r.json()),
    staleTime: 60_000,
    enabled: role !== "TEACHER",
  });
  const overdue = stats?.overdueFollowUps ?? 0;

  useEffect(() => { groups.flatMap((g) => g.items).forEach((i) => router.prefetch(i.href)); }, [groups, router]);
  useEffect(() => { setPendingHref(null); setMobileOpen(false); setMenuOpen(false); }, [pathname]);
  useEffect(() => { if (localStorage.getItem("sidebar-collapsed") === "true") setCollapsed(true); }, []);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setMobileOpen(false); };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [mobileOpen]);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => { if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setMenuOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [menuOpen]);

  function toggleCollapsed() {
    setCollapsed((v) => { localStorage.setItem("sidebar-collapsed", String(!v)); return !v; });
  }

  function isActive(href: string) {
    if (pendingHref) return pendingHref === href;
    return pathname === href || pathname.startsWith(href + "/");
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  }

  const isCollapsed = collapsed && !mobileOpen;
  const nudge = role === "TEACHER"
    ? { title: "Mark today's classes", body: "Hold students are kept out of the sheet.", cta: "Open attendance" }
    : overdue > 0
      ? { title: `${overdue} follow-up${overdue === 1 ? "" : "s"} overdue`, body: role === "ADMIN" ? "Across all counsellors." : "Call the oldest first.", cta: "Open follow-ups" }
      : null;

  return (
    <div className="min-h-screen bg-[#F4F5FB]">
      {mobileOpen && <div className="fixed inset-0 z-40 bg-[#14162B]/40 lg:hidden" onClick={() => setMobileOpen(false)} aria-hidden="true" />}

      {/* Sidebar: floating card on desktop, drawer on phones */}
      <aside
        className={cn(
          "fixed z-50 flex flex-col bg-white transition-all duration-200",
          "inset-y-0 left-0 w-64 shadow-xl lg:shadow-none lg:inset-y-4 lg:left-4 lg:rounded-3xl",
          isCollapsed ? "lg:w-[76px]" : "lg:w-60",
          mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0",
        )}
      >
        <div className={cn("h-[4.5rem] flex items-center shrink-0", isCollapsed ? "justify-center" : "px-5 gap-2")}>
          {!isCollapsed && (
            <Link href={HOME[role]} className="flex-1 min-w-0">
              <Image src="/logo.png" alt="Global Gate" width={120} height={40} className="h-10 w-auto object-contain" priority />
            </Link>
          )}
          <button onClick={toggleCollapsed} className="hidden lg:flex p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-[#F4F5FB]" title={collapsed ? "Expand menu" : "Collapse menu"}>
            {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
          </button>
          <button onClick={() => setMobileOpen(false)} className="lg:hidden p-1.5 rounded-lg text-gray-500 hover:bg-[#F4F5FB]" aria-label="Close menu"><X size={18} /></button>
        </div>

        <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 pb-3">
          {groups.map((g, gi) => (
            <div key={g.label} className={gi > 0 ? "mt-4" : ""}>
              {isCollapsed
                ? gi > 0 && <div className="mx-3 mb-2 h-px bg-gray-100" />
                : <p className="px-3 mb-1.5 text-xs font-semibold text-[#8A8FA3]">{g.label}</p>}
              <div className="space-y-0.5">
                {g.items.map((item) => {
                  const active = isActive(item.href);
                  const badge = item.badge === "overdue" && overdue > 0 ? overdue : 0;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setPendingHref(item.href)}
                      title={isCollapsed ? item.label : undefined}
                      className={cn(
                        "relative flex items-center gap-3 h-11 rounded-xl text-sm font-medium transition-colors",
                        isCollapsed ? "justify-center" : "px-3",
                        active
                          ? "bg-[#4F46E5] text-white shadow-[0_8px_20px_-8px_rgba(79,70,229,0.7)]"
                          : "text-[#4B5065] hover:bg-[#F4F5FB] hover:text-[#14162B]",
                      )}
                    >
                      <item.icon size={18} className="shrink-0" />
                      {!isCollapsed && <span className="flex-1 truncate">{item.label}</span>}
                      {badge > 0 && (isCollapsed
                        ? <span className="absolute top-2 right-3 w-2 h-2 rounded-full bg-rose-500" />
                        : <span className={cn("text-[11px] font-bold px-1.5 rounded-full", active ? "bg-white/20 text-white" : "bg-rose-100 text-rose-700")}>{badge}</span>)}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {nudge && !isCollapsed && (
          <div className="p-3 shrink-0">
            <div className="rounded-2xl bg-[#1E1B4B] p-4 text-white">
              <p className="text-sm font-bold">{nudge.title}</p>
              <p className="mt-1 text-xs leading-relaxed text-indigo-200">{nudge.body}</p>
              <Link href={FOLLOWUPS[role]} className="mt-3 flex h-9 items-center justify-center rounded-xl bg-[#4F46E5] text-sm font-semibold text-white hover:bg-[#4338CA]">
                {nudge.cta}
              </Link>
            </div>
          </div>
        )}
      </aside>

      <div className={cn("transition-[padding] duration-200", collapsed ? "lg:pl-[108px]" : "lg:pl-[17rem]")}>
        {/* Top bar: one bell, one Add lead, one profile menu (with sign out) */}
        <header className="sticky top-0 z-30 h-[4.5rem] bg-[#F4F5FB]/85 backdrop-blur supports-[backdrop-filter]:bg-[#F4F5FB]/70">
          <div className="h-full max-w-screen-xl mx-auto px-4 sm:px-6 flex items-center gap-3">
            <button onClick={() => setMobileOpen(true)} className="lg:hidden w-10 h-10 rounded-xl bg-white flex items-center justify-center text-[#14162B]" aria-label="Open menu" aria-expanded={mobileOpen}>
              <Menu size={20} />
            </button>
            <Link href={HOME[role]} className="lg:hidden">
              <Image src="/logo.png" alt="Global Gate" width={100} height={34} className="h-8 w-auto object-contain" />
            </Link>
            <p className="hidden lg:block text-sm text-[#6B7085]">{todayLabel()}</p>

            <div className="ml-auto flex items-center gap-2 sm:gap-3">
              <NotificationBell />
              <Link
                href={ADD_LEAD[role]}
                className="hidden sm:flex items-center gap-2 h-10 px-4 rounded-xl bg-[#4F46E5] text-white text-sm font-semibold shadow-[0_10px_24px_-12px_rgba(79,70,229,0.9)] hover:bg-[#4338CA]"
              >
                <Plus size={17} strokeWidth={2.4} />Add lead
              </Link>
              <div className="relative" ref={menuRef}>
                <button onClick={() => setMenuOpen((v) => !v)} className="flex items-center gap-2.5 h-11 pl-1 pr-2 rounded-full hover:bg-white" aria-haspopup="menu" aria-expanded={menuOpen}>
                  <span className="w-9 h-9 rounded-full bg-[#E0E7FF] text-[#3730A3] flex items-center justify-center font-bold text-sm">{user.name.charAt(0).toUpperCase()}</span>
                  <span className="hidden md:block text-left leading-tight">
                    <span className="block text-sm font-bold text-[#14162B] max-w-[10rem] truncate">{user.name}</span>
                    <span className="block text-xs text-[#6B7085]">{ROLE_LABEL[role]}</span>
                  </span>
                  <ChevronDown size={14} className="hidden md:block text-[#8A8FA3]" />
                </button>
                {menuOpen && (
                  <div role="menu" className="absolute right-0 top-12 w-56 rounded-2xl bg-white p-1.5 shadow-[0_20px_50px_-16px_rgba(20,22,43,0.35)] border border-[#ECEEF5] z-50">
                    <div className="px-3 py-2">
                      <p className="text-sm font-semibold text-[#14162B] truncate">{user.name}</p>
                      <p className="text-xs text-[#6B7085] truncate">{user.email}</p>
                    </div>
                    <div className="h-px bg-[#F0F1F6] my-1" />
                    <button role="menuitem" onClick={handleLogout} className="w-full flex items-center gap-2.5 h-10 px-3 rounded-xl text-sm text-rose-600 hover:bg-rose-50">
                      <LogOut size={15} />Sign out
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>

        <main className="px-4 sm:px-6 pb-24 lg:pb-10 pt-2">
          <div className="max-w-screen-xl mx-auto">{children}</div>
        </main>
      </div>

      {/* Phones: Add lead as the one floating button (the top-bar one is hidden there) */}
      <Link
        href={ADD_LEAD[role]}
        aria-label="Add lead"
        className="sm:hidden fixed bottom-5 right-5 z-40 w-14 h-14 rounded-2xl bg-gradient-to-br from-[#4F46E5] to-[#2563EB] text-white flex items-center justify-center shadow-[0_16px_30px_-12px_rgba(79,70,229,0.9)]"
      >
        <Plus size={24} strokeWidth={2.4} />
      </Link>
    </div>
  );
}
