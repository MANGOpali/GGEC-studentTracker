"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import {
  ArrowLeft, Calendar, MessageSquare, CheckCircle, AlertCircle, Pencil,
  Phone, Mail, GraduationCap, Globe, BookOpen, User, Building2, Zap,
  Clock, UserCheck, MapPin, Tag, FileText, MoreHorizontal, GraduationCap as TeacherIcon,
  DollarSign, Loader2, Plus, Check
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import StatusBadge from "@/components/leads/StatusBadge";
import FeeSection from "@/components/leads/FeeSection";
import TasksSection from "@/components/leads/TasksSection";
import DocumentsSection from "@/components/leads/DocumentsSection";
import CredentialsSection from "@/components/leads/CredentialsSection";
import ApplicationsSection from "@/components/leads/ApplicationsSection";
import DocumentChecklist from "@/components/leads/DocumentChecklist";
import WhatsAppMenu from "@/components/leads/WhatsAppMenu";
import { checklistFor } from "@/lib/checklists";
import LogCallDialog, { type CallTarget } from "@/components/leads/LogCallDialog";
import FollowUpPicker from "@/components/leads/FollowUpPicker";
import { FOLLOWUP_EXCLUDED_STATUSES } from "@/lib/leadStages";
import { CALL_OUTCOME_LABELS } from "@/lib/callOutcomes";
import { format } from "date-fns";
import { formatDate, formatDateTime, formatRelative, STATUS_LABELS, LEAD_TYPE_LABELS, LEAD_TYPE_COLORS, STATUSES_BY_TYPE, EDUCATION_LEVELS } from "@/lib/utils";
import { cn } from "@/lib/utils";
import CountryFlag from "@/components/ui/CountryFlag";
import { useToast } from "@/components/ui/use-toast";

interface Lead {
  id: string; leadId: string; studentName: string; phone: string;
  email: string | null; educationLevel: string; status: string; leadType: string;
  bookingDate: string | null; course: string | null; notes: string | null;
  followUpNotes: string | null; referredBy: string | null;
  checklist: Record<string, boolean> | null;
  summary?: {
    openTasks: number; documents: number; credentials: number; applications: number;
    docTypes: string[]; feeBalance: number | null;
  };
  nextFollowUpAt: string | null; lastContactedAt: string | null;
  createdAt: string; updatedAt: string;
  academicInfo: Record<string, string> | null; englishTest: Record<string, string> | null;
  country: { id: string; name: string } | null;
  source: { id: string; name: string };
  intake: { id: string; name: string } | null;
  branch: { id: string; name: string } | null;
  assignedCounsellor: { id: string; name: string; email: string } | null;
  teacher: { id: string; name: string } | null;
  shift: { id: string; name: string; startTime: string; endTime: string } | null;
  createdBy: { id: string; name: string };
  activities: Array<{
    id: string; action: string; metadata: Record<string, unknown> | null;
    createdAt: string; user: { id: string; name: string; role: string };
  }>;
}

const ACTION_LABELS: Record<string, string> = {
  CREATE_LEAD: "Created lead", UPDATE_LEAD: "Updated lead",
  ASSIGN_LEAD: "Assigned lead", CHANGE_STATUS: "Changed status",
  ADD_NOTE: "Added note", SCHEDULE_FOLLOWUP: "Scheduled follow-up",
  COMPLETE_COUNSELLING: "Completed counselling", ARCHIVE_LEAD: "Archived lead",
  LOGIN: "Logged in",
  LOG_CALL: "Logged a call", MESSAGE_SENT: "Sent a message",
  FEE_UPDATED: "Updated fees", PAYMENT_RECORDED: "Recorded a payment", PAYMENT_DELETED: "Deleted a payment",
  APPLICATION_UPDATED: "Updated an application",
};

function activityLabel(a: { action: string; metadata?: Record<string, unknown> | null }) {
  if (a.action === "SCHEDULE_FOLLOWUP" && a.metadata?.completed) return "Completed follow-up";
  return ACTION_LABELS[a.action] || a.action;
}

const ACTION_COLORS: Record<string, string> = {
  CREATE_LEAD: "bg-green-100 text-green-600",
  CHANGE_STATUS: "bg-indigo-100 text-indigo-600",
  ADD_NOTE: "bg-amber-100 text-amber-600",
  SCHEDULE_FOLLOWUP: "bg-purple-100 text-purple-600",
  ASSIGN_LEAD: "bg-teal-100 text-teal-600",
  UPDATE_LEAD: "bg-gray-100 text-gray-600",
  LOG_CALL: "bg-green-100 text-green-600",
  MESSAGE_SENT: "bg-emerald-100 text-emerald-600",
  PAYMENT_RECORDED: "bg-emerald-100 text-emerald-600",
  PAYMENT_DELETED: "bg-red-100 text-red-600",
  APPLICATION_UPDATED: "bg-indigo-100 text-indigo-600",
};

const TYPE_CONFIG: Record<string, { bar: string; light: string; text: string }> = {
  STUDY_ABROAD: { bar: "bg-indigo-500",   light: "bg-indigo-50",   text: "text-indigo-600" },
  IELTS_CLASS:  { bar: "bg-violet-500", light: "bg-violet-50", text: "text-violet-600" },
  PTE_CLASS:    { bar: "bg-orange-500", light: "bg-orange-50", text: "text-orange-600" },
  DATE_BOOKING: { bar: "bg-teal-500",   light: "bg-teal-50",   text: "text-teal-600" },
};

const DETAIL_TABS = ["overview", "activity", "applications", "tasks", "documents", "credentials", "fees"] as const;
type DetailTab = (typeof DETAIL_TABS)[number];

function InfoRow({ label, value, icon: Icon }: { label: string; value: React.ReactNode; icon?: React.ElementType }) {
  return (
    <div className="flex items-start justify-between gap-3 py-2.5 border-b border-gray-50 last:border-0">
      <div className="flex items-center gap-2 text-gray-400 flex-shrink-0">
        {Icon && <Icon size={13} />}
        <span className="text-xs font-medium">{label}</span>
      </div>
      <div className="text-sm font-medium text-gray-800 text-right">{value}</div>
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="py-2.5 border-b border-gray-50 last:border-0">
      <p className="text-[10px] font-semibold text-gray-400 mb-0.5">{label}</p>
      <p className="text-sm text-gray-800 font-medium leading-snug">{value}</p>
    </div>
  );
}

function SideRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <span className="text-xs text-gray-400 flex-shrink-0">{label}</span>
      <span className="text-xs font-medium text-gray-700 text-right flex items-center gap-1">{value}</span>
    </div>
  );
}

function LeadDetailSkeleton() {
  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <Skeleton className="h-28 rounded-2xl" />
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 space-y-5">
          <Skeleton className="h-48 rounded-2xl" />
          <Skeleton className="h-64 rounded-2xl" />
        </div>
        <div className="space-y-4">
          <Skeleton className="h-56 rounded-2xl" />
          <Skeleton className="h-40 rounded-2xl" />
        </div>
      </div>
    </div>
  );
}

export default function LeadDetailClient({ id }: { id: string }) {
  const { toast } = useToast();
  const router = useRouter();
  const queryClient = useQueryClient();

  const { data: lead, isLoading } = useQuery<Lead>({
    queryKey: ["lead", id],
    queryFn: async () => {
      const r = await fetch(`/api/leads/${id}`);
      if (r.status === 404 || r.status === 403) { router.back(); return null as unknown as Lead; }
      return (await r.json()).lead as Lead;
    },
    staleTime: 30_000,
  });

  const { data: refData } = useQuery({
    queryKey: ["reference"],
    queryFn: () => fetch("/api/reference").then((r) => r.json()),
    staleTime: 10 * 60_000,
  });

  const { data: meData } = useQuery({
    queryKey: ["me"],
    queryFn: () => fetch("/api/auth/me").then((r) => r.json()),
    staleTime: 5 * 60_000,
  });
  const myRole: string = meData?.user?.role ?? "";
  // UK profile assessment: counsellors and admin, study-abroad leads
  const canAssess = (myRole === "ADMIN" || myRole === "COUNSELLOR") && lead?.leadType === "STUDY_ABROAD";
  const assessHref = `${myRole === "ADMIN" ? "/admin" : "/counsellor"}/assessment?lead=${lead?.id ?? id}`;
  const { data: assessData } = useQuery<{ assessments: { id: string; intake: string; level: string; createdAt: string; createdBy: { name: string }; summary: Record<string, number>; shortlist: { universityId: string; name: string; course: string | null; status: string }[] }[] }>({
    queryKey: ["lead-assessment", lead?.id],
    queryFn: () => fetch(`/api/leads/${lead!.id}/assessment`).then((r) => r.json()),
    enabled: canAssess && !!lead?.id,
    staleTime: 60_000,
  });
  const lastAssessment = assessData?.assessments?.[0];

  const [showStatusDialog,   setShowStatusDialog]   = useState(false);
  const [showNoteDialog,     setShowNoteDialog]     = useState(false);
  const [showFollowUpDialog, setShowFollowUpDialog] = useState(false);
  const [showEditDialog,     setShowEditDialog]     = useState(false);
  const [showAddProgramDialog, setShowAddProgramDialog] = useState(false);
  const [newStatus,     setNewStatus]     = useState("");
  const [statusFollowUp, setStatusFollowUp] = useState("");
  const [callTarget,    setCallTarget]    = useState<CallTarget | null>(null);
  const [note,          setNote]          = useState("");
  const [followUpDate,  setFollowUpDate]  = useState("");
  const [followUpNotes, setFollowUpNotes] = useState("");
  const [saving,        setSaving]        = useState(false);
  const [addingProgram, setAddingProgram] = useState(false);
  const [editFields,    setEditFields]    = useState<Record<string, string>>({});
  const [activeTab,     setActiveTab]     = useState<DetailTab>("overview");

  // Restore tab from the URL hash (e.g. /leads/abc#documents)
  useEffect(() => {
    const h = window.location.hash.slice(1) as DetailTab;
    if (DETAIL_TABS.includes(h)) setActiveTab(h);
  }, []);

  if (isLoading || !lead) return <LeadDetailSkeleton />;

  // Counts come with the lead itself (one request); each tab loads its own detail when opened
  const summary = lead.summary;
  const isStudyAbroad = lead.leadType === "STUDY_ABROAD";
  const hasFees = lead.leadType === "IELTS_CLASS" || lead.leadType === "PTE_CLASS";
  const visibleTabs: { key: DetailTab; label: string; icon: React.ElementType; count?: number }[] = [
    { key: "overview",    label: "Overview",    icon: User },
    { key: "activity",    label: "Activity",    icon: Clock,      count: lead.activities.length },
    ...(isStudyAbroad ? [{ key: "applications" as DetailTab, label: "Applications", icon: GraduationCap, count: summary?.applications }] : []),
    { key: "tasks",       label: "Tasks",       icon: CheckCircle, count: summary?.openTasks },
    { key: "documents",   label: "Documents",   icon: FileText,   count: summary?.documents },
    { key: "credentials", label: "Credentials", icon: Tag,        count: summary?.credentials },
    ...(hasFees ? [{ key: "fees" as DetailTab, label: "Fees", icon: DollarSign }] : []),
  ];

  // A #fees hash on a non-class lead falls back to Overview
  const currentTab: DetailTab =
    (activeTab === "fees" && !hasFees) || (activeTab === "applications" && !isStudyAbroad) ? "overview" : activeTab;

  function selectTab(tab: DetailTab) {
    setActiveTab(tab);
    window.history.replaceState(null, "", tab === "overview" ? window.location.pathname : `#${tab}`);
  }

  const uploadedDocTypes = new Set(summary?.docTypes ?? []);
  const missingDocs = isStudyAbroad
    ? checklistFor(lead.country?.name).filter((i) => !uploadedDocTypes.has(i) && !lead.checklist?.[i])
    : [];
  const feeBalance = summary?.feeBalance ?? null;
  const programme = isStudyAbroad
    ? (lead.country ? `study in ${lead.country.name}` : "studying abroad")
    : (LEAD_TYPE_LABELS[lead.leadType] ?? "your course");

  const typeConfig = TYPE_CONFIG[lead.leadType] ?? { bar: "bg-gray-400", light: "bg-gray-50", text: "text-gray-600" };
  const isOverdue = lead.nextFollowUpAt && new Date(lead.nextFollowUpAt) < new Date();

  // Every open lead must leave the status dialog with a next step scheduled
  const statusNeedsFollowUp = !!newStatus && !(FOLLOWUP_EXCLUDED_STATUSES as readonly string[]).includes(newStatus);
  function openStatusDialog() {
    setNewStatus(lead!.status);
    const next = lead!.nextFollowUpAt && new Date(lead!.nextFollowUpAt) > new Date()
      ? format(new Date(lead!.nextFollowUpAt), "yyyy-MM-dd'T'HH:mm")
      : "";
    setStatusFollowUp(next);
    setShowStatusDialog(true);
  }

  function openEdit() {
    setEditFields({
      leadType: lead!.leadType,
      studentName: lead!.studentName, phone: lead!.phone, email: lead!.email || "",
      educationLevel: lead!.educationLevel, countryId: lead!.country?.id || "",
      course: lead!.course || "", intakeId: lead!.intake?.id || "",
      branchId: lead!.branch?.id || "", assignedCounsellorId: lead!.assignedCounsellor?.id || "",
      teacherId: lead!.teacher?.id || "",
      shiftId: lead!.shift?.id || "",
      notes: lead!.notes || "", bookingDate: lead!.bookingDate ? lead!.bookingDate.slice(0, 10) : "",
    });
    setShowEditDialog(true);
  }

  async function addToProgram(type: string) {
    setAddingProgram(true);
    try {
      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadType: type,
          studentName: lead!.studentName,
          phone: lead!.phone,
          email: lead!.email || undefined,
          educationLevel: lead!.educationLevel,
          sourceId: lead!.source.id,
          branchId: lead!.branch?.id || undefined,
          notes: `Linked from ${lead!.leadId}`,
        }),
      });
      const json = await res.json();
      if (res.ok) {
        setShowAddProgramDialog(false);
        toast({ title: "New lead created", description: `${LEAD_TYPE_LABELS[type] ?? type} lead created — ${json.lead.leadId}` });
        router.push(`/leads/${json.lead.id}`);
      } else {
        toast({ variant: "destructive", title: "Error", description: json.error || "Failed to create lead" });
      }
    } finally { setAddingProgram(false); }
  }

  async function saveEdit() {
    setSaving(true);
    try {
      const res = await fetch(`/api/leads/${lead!.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(editFields) });
      if (res.ok) { await queryClient.invalidateQueries({ queryKey: ["lead", id] }); setShowEditDialog(false); toast({ title: "Lead updated" }); }
      else { const j = await res.json(); toast({ variant: "destructive", title: "Error", description: j.error || "Failed to update" }); }
    } finally { setSaving(false); }
  }

  async function changeStatus() {
    setSaving(true);
    try {
      const body: Record<string, string> = { status: newStatus };
      if (statusFollowUp && statusNeedsFollowUp) body.nextFollowUpAt = new Date(statusFollowUp).toISOString();
      const res = await fetch(`/api/leads/${lead!.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (res.ok) { await queryClient.invalidateQueries({ queryKey: ["lead", id] }); setShowStatusDialog(false); toast({ title: "Status updated" }); }
    } finally { setSaving(false); }
  }

  async function addNote() {
    if (!note.trim()) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/leads/${lead!.id}/activity`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ note }) });
      if (res.ok) { await queryClient.invalidateQueries({ queryKey: ["lead", id] }); setNote(""); setShowNoteDialog(false); toast({ title: "Note added" }); }
    } finally { setSaving(false); }
  }

  async function scheduleFollowUp() {
    if (!followUpDate) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/leads/${lead!.id}/followup`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nextFollowUpAt: new Date(followUpDate).toISOString(), notes: followUpNotes }) });
      if (res.ok) { await queryClient.invalidateQueries({ queryKey: ["lead", id] }); setShowFollowUpDialog(false); toast({ title: "Follow-up scheduled" }); }
    } finally { setSaving(false); }
  }

  async function completeFollowUp() {
    if (!confirm("Mark this follow-up as done? It will be removed from the follow-up list.")) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/leads/${lead!.id}/followup`, { method: "DELETE" });
      if (res.ok) {
        await queryClient.invalidateQueries({ queryKey: ["lead", id] });
        queryClient.invalidateQueries({ queryKey: ["followups"] });
        queryClient.invalidateQueries({ queryKey: ["students"] });
        toast({ title: "Follow-up done" });
      } else {
        toast({ variant: "destructive", title: "Could not complete the follow-up" });
      }
    } finally { setSaving(false); }
  }

  return (
    <div className="max-w-5xl mx-auto space-y-5">

      {/* Header */}
      <div className="bg-white rounded-[22px] overflow-hidden">
        <div className="px-4 sm:px-5 py-4 flex flex-wrap items-start gap-3">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <button onClick={() => router.back()} className="w-7 h-7 rounded-lg border border-gray-200 flex items-center justify-center text-gray-400 hover:text-gray-600 hover:bg-gray-50 transition-colors flex-shrink-0">
              <ArrowLeft size={14} />
            </button>
            <div className={cn("w-9 h-9 rounded-xl flex items-center justify-center text-sm font-bold flex-shrink-0", typeConfig.light, typeConfig.text)}>
              {lead.studentName.charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl font-extrabold tracking-tight text-[#14162B] leading-tight">{lead.studentName}</h1>
                {lead.country && <CountryFlag country={lead.country.name} />}
                <StatusBadge status={lead.status} />
                <span className={cn("px-2 py-0.5 rounded-full text-[10px] font-semibold", LEAD_TYPE_COLORS[lead.leadType] ?? "bg-gray-100 text-gray-600")}>
                  {LEAD_TYPE_LABELS[lead.leadType] ?? lead.leadType}
                </span>
              </div>
              <div className="flex items-center gap-2.5 mt-0.5 flex-wrap">
                <span className="font-mono text-[11px] font-semibold text-indigo-600 bg-indigo-50 px-1.5 py-0.5 rounded">{lead.leadId}</span>
                <span className="text-xs text-gray-400">{lead.phone}</span>
                {lead.email && <span className="text-xs text-gray-400 hidden sm:inline">{lead.email}</span>}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0 flex-wrap">
            {/* Calling opens the log dialog, so there is one Call button and no separate "Log call" */}
            <a
              href={`tel:${lead.phone}`}
              onClick={() => setTimeout(() => setCallTarget(lead), 400)}
              className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-emerald-100 text-emerald-800 text-sm font-semibold hover:bg-emerald-200 transition-colors"
            >
              <Phone size={15} />Call
            </a>
            <WhatsAppMenu
              leadId={lead.id}
              phone={lead.phone}
              context={{
                studentName: lead.studentName,
                staffName: meData?.user?.name ?? "Global Gate",
                leadType: lead.leadType,
                programme,
                nextFollowUpAt: lead.nextFollowUpAt,
                shift: lead.shift,
                balance: feeBalance,
                missingDocs,
              }}
            />
            {canAssess && (
              <Link href={assessHref} className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-[#EEF0FF] text-[#3730A3] text-sm font-semibold hover:bg-[#E0E3FF] transition-colors">
                <CheckCircle size={15} />Profile assessment
              </Link>
            )}
            <Button onClick={openStatusDialog} className="h-10 gap-2 px-4 rounded-xl text-sm font-semibold shadow-[0_10px_24px_-12px_rgba(79,70,229,0.9)]">
              <Zap size={15} />Change status
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button aria-label="More actions" className="w-10 h-10 rounded-xl bg-[#F4F5FB] text-[#14162B] flex items-center justify-center hover:bg-[#ECEEF5] transition-colors">
                  <MoreHorizontal size={18} />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56 rounded-2xl p-1.5">
                <DropdownMenuItem onSelect={openEdit} className="h-10 gap-2.5 rounded-xl"><Pencil size={15} />Edit details</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setShowFollowUpDialog(true)} className="h-10 gap-2.5 rounded-xl"><Calendar size={15} />Schedule follow-up</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setCallTarget(lead)} className="h-10 gap-2.5 rounded-xl"><Phone size={15} />Log a past call</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => { setNote(""); setShowNoteDialog(true); }} className="h-10 gap-2.5 rounded-xl"><MessageSquare size={15} />Add note</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setShowAddProgramDialog(true)} className="h-10 gap-2.5 rounded-xl"><Plus size={15} />Add to another program</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Left: tabbed content */}
        <div className="lg:col-span-2 space-y-4">
          <div className="flex gap-0.5 p-1 bg-[#E9EBF4] rounded-2xl overflow-x-auto no-scrollbar">
            {visibleTabs.map((t) => {
              const active = currentTab === t.key;
              return (
                <button
                  key={t.key}
                  onClick={() => selectTab(t.key)}
                  className={cn(
                    "flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-medium whitespace-nowrap transition-all",
                    active ? "bg-white text-indigo-700 shadow-sm" : "text-gray-500 hover:text-gray-800 hover:bg-white/60",
                  )}
                >
                  <t.icon size={13} className={active ? "text-indigo-600" : "text-gray-400"} />
                  {t.label}
                  {!!t.count && (
                    <span className={cn(
                      "text-[10px] min-w-[16px] px-1 py-px rounded-full tabular-nums",
                      active ? "bg-indigo-50 text-indigo-700" : "bg-gray-200/80 text-gray-500",
                    )}>{t.count}</span>
                  )}
                </button>
              );
            })}
          </div>

          {currentTab === "overview" && (
            <>
              {/* Student Details */}
              <div className="bg-white rounded-[22px] overflow-hidden">
                <div className="px-5 py-3 border-b border-[#F0F1F6]">
                  <span className="text-xs font-semibold text-gray-400">Student</span>
                </div>
                <div className="px-5 py-2 grid grid-cols-2 sm:grid-cols-3 gap-x-6">
                  <Field label="Phone" value={lead.phone} />
                  <Field label="Email" value={lead.email || "—"} />
                  <Field label="Education" value={lead.educationLevel} />
                  {lead.country && <Field label="Country" value={lead.country.name} />}
                  {lead.course   && <Field label="Course"  value={lead.course} />}
                  {lead.intake   && <Field label="Intake"  value={lead.intake.name} />}
                  {lead.leadType === "DATE_BOOKING" && lead.bookingDate && (
                    <Field label="Booking Date" value={formatDate(lead.bookingDate)} />
                  )}
                  {lead.academicInfo && Object.entries(lead.academicInfo).map(([k, v]) => v ? (
                    <Field key={k} label={k.replace(/([A-Z])/g, " $1")} value={v} />
                  ) : null)}
                </div>
                {lead.notes && (
                  <div className="mx-5 mb-4 mt-1 bg-amber-50 border border-amber-100 rounded-xl px-4 py-3">
                    <p className="text-xs font-semibold text-amber-600 mb-1">Notes</p>
                    <p className="text-sm text-amber-900 whitespace-pre-line leading-relaxed">{lead.notes}</p>
                  </div>
                )}
              </div>

              {/* Latest activity preview */}
              {lead.activities.length > 0 && (
                <div className="bg-white rounded-[22px] px-5 py-3">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold text-gray-400">Latest activity</span>
                    <button onClick={() => selectTab("activity")} className="text-xs text-indigo-600 hover:underline">View all</button>
                  </div>
                  {lead.activities.slice(0, 3).map((a) => (
                    <div key={a.id} className="flex items-center justify-between gap-3 py-1.5 text-xs">
                      <span className="text-gray-700 truncate">
                        <span className="font-semibold">{a.user.name}</span>{" "}
                        <span className="text-gray-500">{activityLabel(a)}</span>
                        {a.action === "CHANGE_STATUS" && a.metadata?.to != null && (
                          <span className="text-gray-500"> → {STATUS_LABELS[a.metadata.to as string] ?? String(a.metadata.to)}</span>
                        )}
                      </span>
                      <span className="text-gray-400 flex-shrink-0">{formatRelative(a.createdAt)}</span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {currentTab === "activity" && (
            <div className="bg-white rounded-[22px] overflow-hidden">
              <div className="px-5 py-3 border-b border-[#F0F1F6] flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-gray-400">Activity</span>
                  {lead.activities.length > 0 && <span className="text-[10px] text-gray-400 bg-gray-100 px-1.5 py-0.5 rounded-full">{lead.activities.length}</span>}
                </div>
                <button onClick={() => { setNote(""); setShowNoteDialog(true); }} className="text-xs text-indigo-600 hover:text-indigo-700 font-medium flex items-center gap-1">
                  <MessageSquare size={11} />Note
                </button>
              </div>

              <div className="px-5 py-4">
                {lead.activities.length === 0 ? (
                  <div className="text-center py-8 text-gray-400">
                    <Clock size={28} className="mx-auto mb-2 opacity-30" />
                    <p className="text-sm">No activity yet</p>
                  </div>
                ) : (
                  <div className="relative">
                    {/* vertical timeline line */}
                    <div className="absolute left-3.5 top-2 bottom-2 w-px bg-gray-100" />
                    <div className="space-y-4">
                      {lead.activities.map((activity) => (
                        <div key={activity.id} className="flex gap-4 relative">
                          <div className={cn("w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0 z-10 ring-2 ring-white",
                            ACTION_COLORS[activity.action] ?? "bg-gray-100 text-gray-500")}>
                            {activity.user.name.charAt(0).toUpperCase()}
                          </div>
                          <div className="flex-1 min-w-0 pt-0.5">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-semibold text-gray-800">{activity.user.name}</span>
                              <span className="text-sm text-gray-500">{activityLabel(activity)}</span>
                            </div>
                            {activity.action === "CHANGE_STATUS" && activity.metadata && (
                              <div className="flex items-center gap-1.5 mt-1">
                                <span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full">{STATUS_LABELS[activity.metadata.from as string]}</span>
                                <ArrowLeft size={10} className="text-gray-400 rotate-180" />
                                <span className="text-xs bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded-full">{STATUS_LABELS[activity.metadata.to as string]}</span>
                              </div>
                            )}
                            {activity.action === "ADD_NOTE" && activity.metadata?.note != null && (
                              <p className="text-xs text-gray-600 mt-1 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2 leading-relaxed">
                                {String(activity.metadata.note)}
                              </p>
                            )}
                            {activity.action === "LOG_CALL" && activity.metadata && (
                            <div className="mt-1 space-y-1">
                              <span className={cn("text-xs px-2 py-0.5 rounded-full",
                                activity.metadata.outcome === "ANSWERED" ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-600")}>
                                {CALL_OUTCOME_LABELS[String(activity.metadata.outcome)] ?? String(activity.metadata.outcome)}
                              </span>
                              {activity.metadata.note != null && (
                                <p className="text-xs text-gray-600 bg-green-50 border border-green-100 rounded-lg px-3 py-2 leading-relaxed">{String(activity.metadata.note)}</p>
                              )}
                            </div>
                          )}
                          {activity.action === "MESSAGE_SENT" && activity.metadata?.template != null && (
                            <p className="text-xs text-gray-500 mt-0.5">WhatsApp · {String(activity.metadata.template)}</p>
                          )}
                          {(activity.action === "PAYMENT_RECORDED" || activity.action === "PAYMENT_DELETED") && activity.metadata?.amount != null && (
                            <p className="text-xs text-gray-500 mt-0.5">NPR {Number(activity.metadata.amount).toLocaleString()}{activity.metadata.receiptNo != null ? ` · Receipt #${String(activity.metadata.receiptNo)}` : ""}</p>
                          )}
                          {activity.action === "APPLICATION_UPDATED" && activity.metadata?.summary != null && (
                            <p className="text-xs text-gray-500 mt-0.5">{String(activity.metadata.summary)}</p>
                          )}
                          {activity.action === "ASSIGN_LEAD" && activity.metadata && (
                              <p className="text-xs text-gray-500 mt-0.5">→ {String(activity.metadata.counsellorName)}{activity.metadata.auto ? " (auto)" : ""}</p>
                            )}
                            <p className="text-xs text-gray-400 mt-1">{formatRelative(activity.createdAt)}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {currentTab === "tasks" && (
            <TasksSection leadId={lead.id} myUserId={meData?.user?.id ?? ""} myRole={myRole} />
          )}

          {currentTab === "documents" && (
            <>
              {isStudyAbroad && (
                <DocumentChecklist
                  leadId={lead.id}
                  countryName={lead.country?.name ?? null}
                  checklist={lead.checklist}
                  canEdit={myRole !== "TEACHER"}
                />
              )}
              <DocumentsSection leadId={lead.id} myRole={myRole} />
            </>
          )}

          {currentTab === "applications" && isStudyAbroad && (
            <ApplicationsSection leadId={lead.id} canEdit={myRole !== "TEACHER"} />
          )}

          {currentTab === "credentials" && <CredentialsSection leadId={lead.id} myRole={myRole} />}

          {currentTab === "fees" && hasFees && (
            <div className="bg-white rounded-[22px] overflow-hidden">
              <div className="px-5 py-4 border-b border-[#F0F1F6] flex items-center gap-2">
                <div className="w-6 h-6 rounded-lg bg-emerald-50 flex items-center justify-center">
                  <DollarSign size={13} className="text-emerald-500" />
                </div>
                <span className="text-sm font-semibold text-gray-700">Fees & Payments</span>
              </div>
              <div className="px-5 py-4">
                <FeeSection leadId={lead.id} role={myRole} />
              </div>
            </div>
          )}
        </div>

        {/* Right column: always-visible summary */}
        <div className="space-y-4 lg:sticky lg:top-4 lg:self-start">
          {/* Lead Info */}
          <div className="bg-white rounded-[22px] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#F0F1F6]">
              <span className="text-xs font-semibold text-gray-400">Details</span>
            </div>
            <div className="px-4 py-1 divide-y divide-[#F0F1F6]">
              <SideRow label="Source" value={lead.source.name} />
              {lead.branch && <SideRow label="Branch" value={lead.branch.name} />}
              <SideRow
                label="Counsellor"
                value={lead.assignedCounsellor
                  ? <span className="flex items-center gap-1.5"><span className="w-4 h-4 rounded-full bg-indigo-100 text-indigo-700 text-[9px] font-bold flex items-center justify-center flex-shrink-0">{lead.assignedCounsellor.name[0]}</span>{lead.assignedCounsellor.name}</span>
                  : <span className="text-gray-400 font-normal">Unassigned</span>}
              />
              {lead.teacher && (
                <SideRow
                  label="Teacher"
                  value={<span className="flex items-center gap-1.5"><span className="w-4 h-4 rounded-full bg-emerald-100 text-emerald-700 text-[9px] font-bold flex items-center justify-center flex-shrink-0">{lead.teacher.name[0]}</span>{lead.teacher.name}</span>}
                />
              )}
              {lead.shift && (
                <SideRow label="Shift" value={`${lead.shift.name} · ${lead.shift.startTime}–${lead.shift.endTime}`} />
              )}
              <SideRow label="Added by" value={`${lead.createdBy.name} · ${formatDate(lead.createdAt)}`} />
              {lead.referredBy && <SideRow label="Referred by" value={lead.referredBy} />}
            </div>
          </div>

          {/* Follow-up */}
          <div className={cn("rounded-2xl border shadow-sm overflow-hidden", isOverdue ? "bg-red-50 border-red-200" : "bg-white border-gray-200")}>
            <div className={cn("px-4 py-3 border-b flex items-center justify-between", isOverdue ? "border-red-100" : "border-gray-100")}>
              <span className="text-xs font-semibold text-gray-400">Follow-up</span>
              {isOverdue && <span className="text-[10px] font-bold bg-red-200 text-red-700 px-1.5 py-0.5 rounded-full">Overdue</span>}
            </div>
            <div className="px-4 py-3 space-y-2">
              {lead.nextFollowUpAt ? (
                <div className="flex items-center gap-2">
                  <Calendar size={13} className={isOverdue ? "text-red-500" : "text-green-500"} />
                  <span className={cn("text-sm font-semibold", isOverdue ? "text-red-700" : "text-gray-800")}>
                    {formatDateTime(lead.nextFollowUpAt)}
                  </span>
                </div>
              ) : (
                <p className="text-xs text-gray-400">Not scheduled</p>
              )}
              {lead.lastContactedAt && (
                <p className="text-xs text-gray-500">Last contact: {formatDate(lead.lastContactedAt)}</p>
              )}
              {lead.followUpNotes && (
                <p className="text-xs text-gray-600 bg-gray-50 rounded-lg px-3 py-2 leading-relaxed">{lead.followUpNotes}</p>
              )}
              <div className="flex items-center gap-4 mt-1">
                <button onClick={() => setShowFollowUpDialog(true)} className="text-xs text-indigo-600 hover:text-indigo-700 font-medium py-1 flex items-center gap-1">
                  <Calendar size={11} />{lead.nextFollowUpAt ? "Reschedule" : "Schedule follow-up"}
                </button>
                {lead.nextFollowUpAt && (
                  <button onClick={completeFollowUp} disabled={saving} className="text-xs text-emerald-700 hover:text-emerald-800 font-medium py-1 flex items-center gap-1 disabled:opacity-50">
                    <Check size={11} />Mark done
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* UK profile assessment: latest saved shortlist */}
          {canAssess && (
            <div className="rounded-2xl border border-gray-200 bg-white shadow-sm overflow-hidden">
              <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
                <span className="text-xs font-semibold text-gray-400">UK assessment</span>
                <Link href={assessHref} className="text-xs font-semibold text-indigo-600 hover:text-indigo-700">{lastAssessment ? "Re-check" : "Start"} →</Link>
              </div>
              <div className="px-4 py-3 space-y-2">
                {lastAssessment ? (
                  <>
                    <p className="text-xs text-gray-500">
                      {lastAssessment.level === "UG" ? "Bachelor's" : "Master's"} · {lastAssessment.intake.replace("_", " ")} · {formatDate(lastAssessment.createdAt)} by {lastAssessment.createdBy.name}
                    </p>
                    <p className="text-xs text-gray-600">{lastAssessment.summary.ok ?? 0} eligible, {lastAssessment.summary.cond ?? 0} with a condition</p>
                    {lastAssessment.shortlist.length > 0 ? (
                      <ul className="space-y-1">
                        {lastAssessment.shortlist.map((s) => (
                          <li key={s.universityId} className={cn("text-xs rounded-lg px-2 py-1.5", s.status === "ok" ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800")}>
                            <span className="font-semibold">{s.name}</span>{s.course && <> · {s.course}</>}
                          </li>
                        ))}
                      </ul>
                    ) : <p className="text-xs text-gray-400">No shortlist saved.</p>}
                  </>
                ) : <p className="text-xs text-gray-400">Not assessed yet. Check which UK universities this student qualifies for.</p>}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── Dialogs ── */}
      <LogCallDialog lead={callTarget} onClose={() => setCallTarget(null)} />

      {/* Edit Lead */}
      <Dialog open={showEditDialog} onOpenChange={setShowEditDialog}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Edit Lead</DialogTitle></DialogHeader>
          <div className="space-y-4">
            {/* Lead Type */}
            <div className="space-y-1.5">
              <Label>Lead Type</Label>
              <div className="flex gap-2 flex-wrap">
                {(["STUDY_ABROAD", "IELTS_CLASS", "PTE_CLASS", "DATE_BOOKING"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setEditFields((f) => ({ ...f, leadType: t }))}
                    className={cn(
                      "px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all",
                      editFields.leadType === t
                        ? "bg-[#4F46E5] text-white border-[#4F46E5]"
                        : "bg-white text-gray-600 border-gray-200 hover:border-gray-300"
                    )}
                  >
                    {LEAD_TYPE_LABELS[t] ?? t}
                  </button>
                ))}
              </div>
            </div>

            <div className="h-px bg-gray-100" />

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Student Name</Label>
                <Input value={editFields.studentName || ""} onChange={(e) => setEditFields((f) => ({ ...f, studentName: e.target.value }))} />
              </div>
              <div className="space-y-1.5">
                <Label>Phone</Label>
                <Input value={editFields.phone || ""} onChange={(e) => setEditFields((f) => ({ ...f, phone: e.target.value }))} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Email</Label>
                <Input type="email" value={editFields.email || ""} onChange={(e) => setEditFields((f) => ({ ...f, email: e.target.value }))} />
              </div>
              <div className="space-y-1.5">
                <Label>Education Level</Label>
                <Select value={editFields.educationLevel || ""} onValueChange={(v) => setEditFields((f) => ({ ...f, educationLevel: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{EDUCATION_LEVELS.map((l) => <SelectItem key={l} value={l}>{l}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>

            {/* Study Abroad fields */}
            {editFields.leadType === "STUDY_ABROAD" && (
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label>Interested Country</Label>
                  <Select value={editFields.countryId || ""} onValueChange={(v) => setEditFields((f) => ({ ...f, countryId: v }))}>
                    <SelectTrigger><SelectValue placeholder="Select country" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="">None</SelectItem>
                      {refData?.countries?.map((c: { id: string; name: string }) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Preferred Course</Label>
                  <Input value={editFields.course || ""} onChange={(e) => setEditFields((f) => ({ ...f, course: e.target.value }))} />
                </div>
              </div>
            )}
            {editFields.leadType === "STUDY_ABROAD" && (
              <div className="space-y-1.5">
                <Label>Intake</Label>
                <Select value={editFields.intakeId || ""} onValueChange={(v) => setEditFields((f) => ({ ...f, intakeId: v }))}>
                  <SelectTrigger><SelectValue placeholder="Select intake" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="">None</SelectItem>
                    {refData?.intakes?.map((i: { id: string; name: string }) => <SelectItem key={i.id} value={i.id}>{i.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* Date Booking field */}
            {editFields.leadType === "DATE_BOOKING" && (
              <div className="space-y-1.5">
                <Label>Test Booking Date</Label>
                <Input type="date" value={editFields.bookingDate || ""} onChange={(e) => setEditFields((f) => ({ ...f, bookingDate: e.target.value }))} />
              </div>
            )}

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Branch</Label>
                <Select value={editFields.branchId || ""} onValueChange={(v) => setEditFields((f) => ({ ...f, branchId: v }))}>
                  <SelectTrigger><SelectValue placeholder="Select branch" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="">None</SelectItem>
                    {refData?.branches?.map((b: { id: string; name: string }) => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Assigned Counsellor</Label>
                <Select value={editFields.assignedCounsellorId || ""} onValueChange={(v) => setEditFields((f) => ({ ...f, assignedCounsellorId: v }))}>
                  <SelectTrigger><SelectValue placeholder="Unassigned" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="">Unassigned</SelectItem>
                    {refData?.counsellors?.map((c: { id: string; name: string }) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Assign Teacher</Label>
                <Select value={editFields.teacherId || ""} onValueChange={(v) => setEditFields((f) => ({ ...f, teacherId: v }))}>
                  <SelectTrigger><SelectValue placeholder="No teacher" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="">No teacher</SelectItem>
                    {refData?.teachers?.map((t: { id: string; name: string }) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Shift</Label>
                <Select value={editFields.shiftId || ""} onValueChange={(v) => setEditFields((f) => ({ ...f, shiftId: v }))}>
                  <SelectTrigger><SelectValue placeholder="No shift" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="">No shift</SelectItem>
                    {refData?.shifts?.map((s: { id: string; name: string; startTime: string; endTime: string }) => (
                      <SelectItem key={s.id} value={s.id}>{s.name} ({s.startTime}–{s.endTime})</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Notes</Label>
              <Textarea rows={3} value={editFields.notes || ""} onChange={(e) => setEditFields((f) => ({ ...f, notes: e.target.value }))} placeholder="Any notes..." />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowEditDialog(false)}>Cancel</Button>
            <Button onClick={saveEdit} disabled={saving}>Save Changes</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add to Program */}
      <Dialog open={showAddProgramDialog} onOpenChange={setShowAddProgramDialog}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Add to Another Program</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-gray-500 -mt-1">
            Creates a new linked lead for <span className="font-semibold text-gray-700">{lead.studentName}</span> with their details pre-filled.
          </p>
          <div className="grid grid-cols-2 gap-3 pt-1">
            {(["STUDY_ABROAD", "IELTS_CLASS", "PTE_CLASS", "DATE_BOOKING"] as const)
              .filter((t) => t !== lead.leadType)
              .map((type) => {
                const cfg = TYPE_CONFIG[type] ?? { light: "bg-gray-50", text: "text-gray-600" };
                return (
                  <button
                    key={type}
                    onClick={() => addToProgram(type)}
                    disabled={addingProgram}
                    className={cn(
                      "rounded-xl border-2 p-4 text-center transition-all hover:border-current hover:shadow-sm disabled:opacity-50",
                      cfg.light, cfg.text, "border-transparent"
                    )}
                  >
                    <p className="text-sm font-semibold">{LEAD_TYPE_LABELS[type] ?? type}</p>
                    <p className="text-[10px] mt-0.5 opacity-60">New lead</p>
                  </button>
                );
              })}
          </div>
          {addingProgram && (
            <div className="flex items-center justify-center gap-2 text-sm text-gray-500">
              <Loader2 size={14} className="animate-spin" />Creating lead…
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Change Status */}
      <Dialog open={showStatusDialog} onOpenChange={setShowStatusDialog}>
        <DialogContent>
          <DialogHeader><DialogTitle>Change Status</DialogTitle></DialogHeader>
          <Select value={newStatus} onValueChange={setNewStatus}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {(STATUSES_BY_TYPE[lead.leadType] ?? STATUSES_BY_TYPE.STUDY_ABROAD).map((s) => (
                <SelectItem key={s} value={s}>{STATUS_LABELS[s] ?? s}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          {statusNeedsFollowUp && (
            <div className="space-y-1.5">
              <Label>Next follow-up <span className="text-amber-600">(required)</span></Label>
              <FollowUpPicker value={statusFollowUp} onChange={setStatusFollowUp} required />
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowStatusDialog(false)}>Cancel</Button>
            <Button onClick={changeStatus} disabled={saving || newStatus === lead.status || (statusNeedsFollowUp && !statusFollowUp)}>Update</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add Note */}
      <Dialog open={showNoteDialog} onOpenChange={setShowNoteDialog}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add Note</DialogTitle></DialogHeader>
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Write your note here..." rows={4} autoFocus />
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowNoteDialog(false)}>Cancel</Button>
            <Button onClick={addNote} disabled={saving || !note.trim()}>Add Note</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Schedule Follow-up */}
      <Dialog open={showFollowUpDialog} onOpenChange={setShowFollowUpDialog}>
        <DialogContent>
          <DialogHeader><DialogTitle>Schedule Follow-up</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Follow-up Date & Time</Label>
              <Input type="datetime-local" value={followUpDate} onChange={(e) => setFollowUpDate(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Notes <span className="text-gray-400 font-normal">(optional)</span></Label>
              <Textarea value={followUpNotes} onChange={(e) => setFollowUpNotes(e.target.value)} placeholder="What to follow up on..." rows={3} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowFollowUpDialog(false)}>Cancel</Button>
            <Button onClick={scheduleFollowUp} disabled={saving || !followUpDate}>Schedule</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
