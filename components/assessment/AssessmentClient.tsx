"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, X, AlertCircle, HelpCircle, Star, MessageCircle, Search, ExternalLink, Copy, Sparkles, TriangleAlert, BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/use-toast";
import { cn, formatDate } from "@/lib/utils";
import { whatsappLink } from "@/lib/messageTemplates";
import type { Rules } from "@/lib/ukSheets/rules";
import {
  assessUniversity, statusRank, withDeadline, whatIf, interestTerms, STATUS_LABEL, PATHWAY_NAMES,
  type Profile, type ProgramInput, type Status, type UniversityResult, type CheckState, type Deadline,
} from "@/lib/ukSheets/assess";
import { nepalToday } from "@/lib/nepalTime";

// ── Data shapes from /api/assessment/data ──
type Texts = Partial<Record<"academic" | "english" | "waiver" | "fee" | "scholarship" | "gap" | "cas", string | null>>;
type Program = ProgramInput & { texts: Texts; otherNotes: Record<string, string> | null; rules: Rules };
type University = {
  id: string; name: string; isPartner: boolean; tabName: string; flyerUrl: string | null; closed: boolean; notes: string | null;
  /** SHEET (partner) or WEB (official website, not a partner) */
  source: string; sourceUrl: string | null; website: string | null; checkedAt: string | null;
  deadlines: Deadline[] | null;
  courses: { UG: number; PG: number };
  programs: Program[];
};
type Sheet = { intake: string; label: string; lastSyncedAt: string | null; lastError: string | null };
type Match = { count: number; sample: string[] };
type Row = { uni: University; result: UniversityResult & { late: boolean; deadline: string | null }; match: Match | null };
type LeadInfo = { id: string; leadId: string; studentName: string; phone: string; educationLevel: string; intake: { name: string } | null; country: { name: string } | null };
type Saved = { id: string; intake: string; level: string; profile: FormState; summary: Record<string, number>; shortlist: ShortItem[]; createdAt: string; createdBy: { name: string } };
type ShortItem = { universityId: string; name: string; column: string; status: Status; course: string | null; fee: number | null };

type FormState = Omit<Profile, "level"> & { level: Profile["level"] };
const EMPTY: FormState = { level: "PG", test: "NONE", bachelorYears: 4, hasMoi: false };

const PILL: Record<Status, string> = {
  ok: "bg-emerald-100 text-emerald-800",
  cond: "bg-amber-100 text-amber-800",
  check: "bg-sky-100 text-sky-800",
  no: "bg-gray-100 text-gray-600",
  closed: "bg-gray-100 text-gray-500",
};
const FILTERS = [
  { key: "all", label: "All" },
  { key: "eligible", label: "Eligible only" },
  { key: "notest", label: "No IELTS / PTE needed" },
  { key: "budget", label: "Within budget" },
  { key: "course", label: "Offers their course" },
] as const;
type FilterKey = (typeof FILTERS)[number]["key"];
/** Sheet data older than this (or a failed sync) shows a warning */
const STALE_MS = 48 * 3600_000;

const gbp = (n: number) => `£${Math.round(n).toLocaleString("en-GB")}`;

/** "Jan 2027" (lead intake) -> the sheet labelled "January 2027" */
function sheetForLeadIntake(sheets: Sheet[], name: string | undefined): string | null {
  if (!name) return null;
  const m = name.match(/([A-Za-z]{3})[A-Za-z]*\s*(\d{4})/);
  if (!m) return null;
  return sheets.find((s) => s.label.slice(0, 3).toLowerCase() === m[1].toLowerCase() && s.label.includes(m[2]))?.intake ?? null;
}

export default function AssessmentClient() {
  return (
    <Suspense fallback={<Skeleton className="h-96 rounded-[22px]" />}>
      <Assessment />
    </Suspense>
  );
}

function Assessment() {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const qc = useQueryClient();
  const { toast } = useToast();
  const leadParam = sp.get("lead");
  const intakeParam = sp.get("intake");

  const [form, setForm] = useState<FormState>(EMPTY);
  const [filter, setFilter] = useState<FilterKey>("all");
  const [nameSearch, setNameSearch] = useState("");
  const [shortlist, setShortlist] = useState<Map<string, ShortItem>>(new Map());
  const [detail, setDetail] = useState<{ uni: University; result: UniversityResult } | null>(null);
  const [saving, setSaving] = useState(false);
  const [prefilled, setPrefilled] = useState(false);

  const { data: leadData } = useQuery<{ lead: LeadInfo; assessments: Saved[] }>({
    queryKey: ["lead-assessment", leadParam],
    queryFn: () => fetch(`/api/leads/${leadParam}/assessment`).then((r) => r.json()),
    enabled: !!leadParam,
  });
  const lead = leadData?.lead;
  const lastSaved = leadData?.assessments?.[0];

  const { data, isLoading } = useQuery<{ sheets: Sheet[]; intake: string | null; universities: University[] }>({
    queryKey: ["assessment-data", intakeParam ?? ""],
    queryFn: () => fetch(`/api/assessment/data${intakeParam ? `?intake=${intakeParam}` : ""}`).then((r) => r.json()),
    staleTime: 10 * 60_000,
    placeholderData: (prev) => prev,
  });
  const sheets = data?.sheets ?? [];
  const intake = data?.intake ?? null;
  const sheetLabel = sheets.find((s) => s.intake === intake)?.label ?? "";

  function setIntake(key: string) {
    const p = new URLSearchParams(sp.toString());
    p.set("intake", key);
    router.replace(`${pathname}?${p}`, { scroll: false });
  }

  // Pre-fill once from the lead: last saved assessment, else the lead's education level and intake
  useEffect(() => {
    if (prefilled || !leadParam || !leadData?.lead || !data) return;
    if (lastSaved) {
      setForm({ ...EMPTY, ...lastSaved.profile });
      setShortlist(new Map(lastSaved.shortlist.map((s) => [s.universityId, s])));
      if (!intakeParam && lastSaved.intake !== intake) setIntake(lastSaved.intake);
    } else {
      const bachelor = /bachelor|master/i.test(leadData.lead.educationLevel);
      setForm({ ...EMPTY, level: bachelor ? "PG" : "UG" });
      const key = sheetForLeadIntake(sheets, leadData.lead.intake?.name);
      if (!intakeParam && key && key !== intake) setIntake(key);
    }
    setPrefilled(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leadData, data, prefilled]);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((f) => ({ ...f, [k]: v }));
  const today = nepalToday();

  // ── Course interest: matching course counts per university (debounced server search) ──
  const [interestQ, setInterestQ] = useState("");
  useEffect(() => { const t = setTimeout(() => setInterestQ(form.interest ?? ""), 400); return () => clearTimeout(t); }, [form.interest]);
  const terms = interestTerms(interestQ);
  const { data: matchData } = useQuery<{ terms: string[]; matches: Record<string, Match> }>({
    queryKey: ["course-match", intake, form.level, terms.join("|")],
    queryFn: () => fetch(`/api/assessment/course-match?intake=${intake}&level=${form.level}&q=${encodeURIComponent(terms.join(","))}`).then((r) => r.json()),
    enabled: !!intake && terms.length > 0,
    staleTime: 10 * 60_000,
    placeholderData: (prev) => prev,
  });
  const matches = terms.length ? matchData?.matches ?? null : null;

  // ── Results (computed in the browser, instant on every change) ──
  const results = useMemo(() => {
    const out: Row[] = [];
    for (const u of data?.universities ?? []) {
      const r = assessUniversity(form, u.programs, u.closed);
      if (!r) continue;
      out.push({ uni: u, result: withDeadline(r, u.deadlines, today), match: matches ? matches[u.id] ?? { count: 0, sample: [] } : null });
    }
    // Best status first; a passed deadline and a missing course sink within the same status; then cheapest
    return out.sort((a, b) =>
      statusRank(a.result.best.status) - statusRank(b.result.best.status) ||
      Number(a.result.late) - Number(b.result.late) ||
      (a.match && b.match ? Number(b.match.count > 0) - Number(a.match.count > 0) : 0) ||
      (a.result.best.fee.min ?? 1e9) - (b.result.best.fee.min ?? 1e9));
  }, [data, form, today, matches]);

  // ── What would change the result ──
  const levers = useMemo(
    () => (data?.universities?.length ? whatIf(form, data.universities, today) : []),
    [data, form, today],
  );

  const sheet = sheets.find((s) => s.intake === intake);
  const stale = !!sheet && (!!sheet.lastError || !sheet.lastSyncedAt || Date.now() - new Date(sheet.lastSyncedAt).getTime() > STALE_MS);

  const counts = useMemo(() => {
    const c: Record<Status, number> = { ok: 0, cond: 0, check: 0, no: 0, closed: 0 };
    for (const r of results) c[r.result.best.status]++;
    return c;
  }, [results]);

  // "Offers their course" only makes sense once a course interest is entered
  useEffect(() => { if (filter === "course" && terms.length === 0) setFilter("all"); }, [filter, terms.length]);

  const shown = results.filter(({ uni, result }) => {
    const b = result.best;
    if (nameSearch && !uni.name.toLowerCase().includes(nameSearch.toLowerCase())) return false;
    if (filter === "eligible") return b.status === "ok";
    if (filter === "notest") return b.noTest && b.status !== "no" && b.status !== "closed";
    if (filter === "budget") return form.budget != null && b.fee.min !== undefined && b.fee.min <= form.budget && b.status !== "no" && b.status !== "closed";
    // Website universities have no course list, so the course filter keeps them visible
    if (filter === "course") return !matches || uni.source === "WEB" || (matches[uni.id]?.count ?? 0) > 0;
    return true;
  });
  const shownPartners = shown.filter((r) => r.uni.source !== "WEB");
  const shownOthers = shown.filter((r) => r.uni.source === "WEB");

  function toggleShort(uni: University, r: UniversityResult, course?: string) {
    setShortlist((prev) => {
      const next = new Map(prev);
      if (next.has(uni.id) && course === undefined) next.delete(uni.id);
      else next.set(uni.id, { universityId: uni.id, name: uni.name, column: r.best.column, status: r.best.status, course: course ?? next.get(uni.id)?.course ?? null, fee: r.best.fee.min ?? null });
      return next;
    });
  }

  function shortlistText(): string {
    const items = [...shortlist.values()];
    const lines = items.map((s, i) => `${i + 1}. ${s.name}${s.course ? ` – ${s.course}` : ""}${s.fee ? ` (from ${gbp(s.fee)}/yr)` : ""}`);
    return `Hi ${lead?.studentName ?? ""}, here are the UK universities that fit your profile for ${sheetLabel}:\n\n${lines.join("\n")}\n\nLet us know which you like and we'll go through the next steps. – Global Gate`;
  }

  async function save() {
    if (!lead || !intake) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/leads/${lead.id}/assessment`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ intake, level: form.level, profile: form, summary: counts, shortlist: [...shortlist.values()] }),
      });
      const d = await res.json();
      if (!res.ok) { toast({ variant: "destructive", title: "Could not save", description: d.error }); return; }
      toast({ title: "Saved to student", description: `${shortlist.size} on the shortlist` });
      qc.invalidateQueries({ queryKey: ["lead-assessment", leadParam] });
      qc.invalidateQueries({ queryKey: ["lead", lead.id] });
    } finally { setSaving(false); }
  }

  const noData = !isLoading && (!data || !intake);

  return (
    <div className="space-y-5 pb-24">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          {lead && (
            <p className="text-sm text-gray-500">
              <Link href={`/leads/${lead.id}`} className="hover:text-indigo-700">{lead.studentName} · {lead.leadId}</Link>
            </p>
          )}
          <h1 className="text-[28px] sm:text-[30px] leading-tight font-extrabold tracking-tight text-[#14162B]">UK profile assessment</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            {intake ? <>Partner universities for {sheetLabel}{sheets.find((s) => s.intake === intake)?.lastSyncedAt && <>, sheet synced {formatDate(sheets.find((s) => s.intake === intake)!.lastSyncedAt!)}</>}.</> : "Matched against the partner sheets."}
            {lastSaved && <> Last saved {formatDate(lastSaved.createdAt)} by {lastSaved.createdBy.name}.</>}
          </p>
        </div>
      </div>

      {stale && sheet && (
        <div role="alert" className="flex gap-2.5 items-start rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 text-sm text-amber-900">
          <TriangleAlert size={17} className="flex-shrink-0 mt-0.5" />
          <p>
            {sheet.lastError
              ? <>The last sync of the {sheet.label} sheet failed ({sheet.lastError}). Results may miss the team&apos;s latest changes.</>
              : sheet.lastSyncedAt
                ? <>The {sheet.label} sheet was last synced {formatDate(sheet.lastSyncedAt)}. Results may miss the team&apos;s latest changes.</>
                : <>The {sheet.label} sheet hasn&apos;t been synced yet.</>}
            {" "}Ask an admin to press Sync now under University data before advising.
          </p>
        </div>
      )}

      {noData ? (
        <div className="bg-white rounded-[22px] p-10 text-center text-sm text-gray-500">No partner sheet has been synced yet. An admin can sync one under University data.</div>
      ) : (
      <div className="flex flex-wrap gap-5 items-start">
        {/* ── Profile ── */}
        <form onSubmit={(e) => e.preventDefault()} className="flex-[1_1_320px] max-w-[400px] min-w-0 bg-white rounded-[22px] p-5 space-y-5">
          <div>
            <h2 className="font-bold text-gray-900">Student profile</h2>
            <p className="text-xs text-gray-500">Results update as you type.</p>
          </div>

          <Segmented label="Intake" value={intake ?? ""} onChange={setIntake} options={sheets.map((s) => ({ value: s.intake, label: s.label }))} />
          <Segmented label="Wants to study" value={form.level} onChange={(v) => set("level", v as Profile["level"])}
            options={[{ value: "UG", label: "Bachelor's (UG)" }, { value: "PG", label: "Master's (PG)" }]} />

          {form.level === "UG" ? (
            <fieldset className="space-y-2">
              <legend className="text-xs font-semibold text-gray-600 mb-2">Grade 12 (NEB)</legend>
              <div className="grid grid-cols-2 gap-2.5">
                <NumField label="Overall GPA" step="0.01" value={form.twelfthGpa} onChange={(v) => set("twelfthGpa", v)} placeholder="e.g. 2.9" />
                <NumField label="or %" value={form.twelfthPercent} onChange={(v) => set("twelfthPercent", v)} placeholder="e.g. 62" />
                <TextField label="Maths grade" value={form.mathsGrade} onChange={(v) => set("mathsGrade", v)} placeholder="B or 2.8" />
                <TextField label="English grade" value={form.englishGrade} onChange={(v) => set("englishGrade", v)} placeholder="B+ or 3.2" />
              </div>
            </fieldset>
          ) : (
            <fieldset className="space-y-2">
              <legend className="text-xs font-semibold text-gray-600 mb-2">Bachelor&apos;s degree</legend>
              <div className="grid grid-cols-2 gap-2.5">
                <label className="text-xs text-gray-500 space-y-1">
                  <span>Duration</span>
                  <select value={form.bachelorYears ?? 4} onChange={(e) => set("bachelorYears", Number(e.target.value) as 3 | 4)} className="w-full h-10 rounded-lg border border-gray-200 bg-white px-2 text-sm text-gray-900">
                    <option value={4}>4 years</option><option value={3}>3 years</option>
                  </select>
                </label>
                <NumField label="Result %" value={form.bachelorPercent} onChange={(v) => set("bachelorPercent", v)} placeholder="e.g. 58" />
                <NumField label="or CGPA" step="0.01" value={form.bachelorCgpa} onChange={(v) => set("bachelorCgpa", v)} placeholder="e.g. 3.1" />
                <TextField label="12th English grade" value={form.englishGrade} onChange={(v) => set("englishGrade", v)} placeholder="B+ or 3.2" />
              </div>
              <label className="flex items-center gap-2 text-sm text-gray-700 pt-1">
                <input type="checkbox" checked={!!form.hasMoi} onChange={(e) => set("hasMoi", e.target.checked)} className="h-4 w-4" />
                Can get an MOI letter (TU, KU, PU…)
              </label>
            </fieldset>
          )}

          <fieldset>
            <legend className="text-xs font-semibold text-gray-600 mb-2">English test</legend>
            <div className="grid grid-cols-3 gap-2.5">
              <label className="text-xs text-gray-500 space-y-1">
                <span>Test</span>
                <select value={form.test} onChange={(e) => set("test", e.target.value as Profile["test"])} className="w-full h-10 rounded-lg border border-gray-200 bg-white px-2 text-sm text-gray-900">
                  <option value="NONE">None yet</option><option value="IELTS">IELTS</option><option value="PTE">PTE</option>
                </select>
              </label>
              <NumField label="Overall" step={form.test === "IELTS" ? "0.5" : "1"} value={form.testOverall} onChange={(v) => set("testOverall", v)} disabled={form.test === "NONE"} />
              <NumField label="Lowest band" step={form.test === "IELTS" ? "0.5" : "1"} value={form.testBand} onChange={(v) => set("testBand", v)} disabled={form.test === "NONE"} />
            </div>
          </fieldset>

          <div className="grid grid-cols-2 gap-2.5">
            <NumField label="Study gap (years)" value={form.gapYears} onChange={(v) => set("gapYears", v)} placeholder="0" />
            <NumField label="Max fee / year (£)" step="500" value={form.budget} onChange={(v) => set("budget", v)} placeholder="e.g. 18000" />
          </div>

          <div className="space-y-1">
            <TextField label="Course interest" value={form.interest} onChange={(v) => set("interest", v)} placeholder="e.g. Business, Computing" />
            <p className="text-[11px] text-gray-500">Separate subjects with commas. Each card shows how many matching courses it has.</p>
          </div>
        </form>

        {/* ── Results ── */}
        <section className="flex-[999_1_560px] min-w-0 space-y-3">
          {levers.length > 0 && (
            <div className="bg-white rounded-2xl px-4 py-3 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-gray-900 mr-1"><Sparkles size={15} className="text-indigo-600" />Would open more</span>
              {levers.map((l) => (
                <button key={l.key} type="button" onClick={() => setForm((f) => ({ ...f, ...l.patch }))}
                  title="Try it: applies this to the profile"
                  className="h-9 px-3 rounded-full border border-indigo-200 bg-indigo-50 text-[13px] font-semibold text-indigo-800 hover:bg-indigo-100">
                  {l.label} <span className="text-emerald-700">+{l.gain} eligible</span>
                </button>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Count n={counts.ok} label="Eligible" tone="text-emerald-700" />
            <Count n={counts.cond} label="With a condition" tone="text-amber-700" />
            <Count n={counts.check} label="Check manually" tone="text-sky-700" />
            <Count n={counts.no + counts.closed} label="Not eligible / closed" tone="text-gray-600" />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {FILTERS.filter((f) => f.key !== "course" || terms.length > 0).map((f) => (
              <button key={f.key} type="button" onClick={() => setFilter(f.key)}
                className={cn("h-9 px-3.5 rounded-full border text-[13px] font-semibold transition-colors",
                  filter === f.key ? "bg-gray-900 text-white border-gray-900" : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50")}>
                {f.label}
              </button>
            ))}
            <div className="relative ml-auto w-full sm:w-56">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <Input value={nameSearch} onChange={(e) => setNameSearch(e.target.value)} placeholder="Find a university…" className="pl-8 h-9 bg-white" />
            </div>
          </div>

          {isLoading && !data ? (
            <div className="space-y-3">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-40 rounded-[20px]" />)}</div>
          ) : (
            <>
              {shownPartners.length === 0 ? (
                <div className="bg-white rounded-[20px] py-10 text-center text-sm text-gray-500">No partner universities match this filter.</div>
              ) : shownPartners.map(({ uni, result, match }) => (
                <UniCard key={uni.id} uni={uni} result={result} level={form.level} intakeShort={sheetLabel} match={match} terms={terms}
                  inShortlist={shortlist.has(uni.id)} onToggle={() => toggleShort(uni, result)} onOpen={() => setDetail({ uni, result })} />
              ))}

              {/* Non-partner universities: below the partners, data from their official websites */}
              <div className="pt-4 space-y-1">
                <h2 className="font-bold text-gray-900">Other UK universities <span className="font-normal text-gray-500">· not partners</span></h2>
                <p className="text-xs text-gray-500">Fees and entry rules from each university&apos;s official website, with the date they were checked. Confirm on the website before advising.</p>
              </div>
              {shownOthers.length === 0 ? (
                <div className="bg-white border border-dashed border-gray-300 rounded-[20px] py-8 text-center text-sm text-gray-500">
                  {results.some((r) => r.uni.source === "WEB") ? "None match this filter." : "No non-partner universities added yet. An admin can add them under University data."}
                </div>
              ) : shownOthers.map(({ uni, result, match }) => (
                <UniCard key={uni.id} uni={uni} result={result} level={form.level} intakeShort={sheetLabel} match={match} terms={terms}
                  inShortlist={shortlist.has(uni.id)} onToggle={() => toggleShort(uni, result)} onOpen={() => setDetail({ uni, result })} />
              ))}
            </>
          )}
        </section>
      </div>
      )}

      {/* ── Shortlist bar ── */}
      {shortlist.size > 0 && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[min(760px,calc(100%-2rem))] bg-[#14162B] text-white rounded-2xl shadow-xl px-4 py-3 flex flex-wrap items-center gap-3">
          <Star size={16} className="text-amber-300" />
          <p className="text-sm font-semibold mr-auto">{shortlist.size} on the shortlist <span className="font-normal text-white/70 hidden sm:inline">· {[...shortlist.values()].map((s) => s.name.replace(/^University of /, "")).join(", ")}</span></p>
          {lead ? (
            <>
              <a href={whatsappLink(lead.phone, shortlistText())} target="_blank" rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-white/10 hover:bg-white/20 text-sm font-semibold">
                <MessageCircle size={14} />WhatsApp
              </a>
              <Button size="sm" className="h-9 bg-white text-[#14162B] hover:bg-gray-100" onClick={save} disabled={saving}>{saving ? "Saving…" : "Save to student"}</Button>
            </>
          ) : (
            <Button size="sm" className="h-9 bg-white text-[#14162B] hover:bg-gray-100"
              onClick={() => { navigator.clipboard.writeText(shortlistText()); toast({ title: "Shortlist copied" }); }}>
              <Copy size={13} className="mr-1" />Copy shortlist
            </Button>
          )}
        </div>
      )}

      {detail && intake && (
        <UniDetail uni={detail.uni} result={detail.result} intake={intake} level={form.level} initialQuery={terms.join(", ")}
          picked={shortlist.get(detail.uni.id)?.course ?? null}
          onPickCourse={(c) => toggleShort(detail.uni, detail.result, c)}
          onClose={() => setDetail(null)} />
      )}
    </div>
  );
}

// ── Pieces ──────────────────────────────────────────────────────────────────────
function Segmented({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  return (
    <div className="space-y-2">
      <span className="text-xs font-semibold text-gray-600">{label}</span>
      <div className="grid gap-1 p-1 rounded-xl bg-[#E9EBF4]" style={{ gridTemplateColumns: `repeat(${Math.max(options.length, 1)}, minmax(0, 1fr))` }} role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}
            className={cn("h-10 rounded-lg text-[13px] font-semibold transition-colors", value === o.value ? "bg-white text-[#3730A3] shadow-sm" : "text-[#4B5065] hover:text-[#14162B]")}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function NumField({ label, value, onChange, step = "1", placeholder, disabled }: { label: string; value: number | null | undefined; onChange: (v: number | null) => void; step?: string; placeholder?: string; disabled?: boolean }) {
  return (
    <label className="text-xs text-gray-500 space-y-1">
      <span>{label}</span>
      <Input type="number" inputMode="decimal" step={step} value={value ?? ""} placeholder={placeholder} disabled={disabled} className="h-10"
        onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))} />
    </label>
  );
}
function TextField({ label, value, onChange, placeholder }: { label: string; value: string | null | undefined; onChange: (v: string | null) => void; placeholder?: string }) {
  return (
    <label className="text-xs text-gray-500 space-y-1">
      <span>{label}</span>
      <Input value={value ?? ""} placeholder={placeholder} className="h-10" onChange={(e) => onChange(e.target.value || null)} />
    </label>
  );
}
function Count({ n, label, tone }: { n: number; label: string; tone: string }) {
  return (
    <div className="bg-white rounded-2xl px-4 py-3">
      <p className={cn("text-2xl font-extrabold tabular-nums", tone)}>{n}</p>
      <p className="text-xs text-gray-600">{label}</p>
    </div>
  );
}
function CheckIcon({ state }: { state: CheckState }) {
  if (state === "ok") return <Check size={16} className="text-emerald-700 flex-shrink-0 mt-0.5" aria-label="Meets" />;
  if (state === "no") return <X size={16} className="text-rose-700 flex-shrink-0 mt-0.5" aria-label="Does not meet" />;
  if (state === "check") return <HelpCircle size={16} className="text-sky-700 flex-shrink-0 mt-0.5" aria-label="Check" />;
  return <AlertCircle size={16} className="text-amber-700 flex-shrink-0 mt-0.5" aria-label="Condition" />;
}

function UniCard({ uni, result, level, intakeShort, match, terms, inShortlist, onToggle, onOpen }: {
  uni: University; result: UniversityResult; level: Profile["level"]; intakeShort: string;
  match: Match | null; terms: string[];
  inShortlist: boolean; onToggle: () => void; onOpen: () => void;
}) {
  const b = result.best;
  const prog = uni.programs.find((p) => p.id === b.programId);
  const fee = b.fee.min !== undefined ? (b.fee.max && b.fee.max !== b.fee.min ? `${gbp(b.fee.min)} – ${gbp(b.fee.max)}` : gbp(b.fee.min)) : "See sheet";
  const nCourses = level === "UG" ? uni.courses.UG : uni.courses.PG;
  const pathway = PATHWAY_NAMES[b.level];
  return (
    <article className={cn("bg-white rounded-[20px] p-5 space-y-3.5", (b.status === "no" || b.status === "closed") && "opacity-80")}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-bold text-gray-900">{uni.name}</h3>
        <span className={cn("text-xs font-bold px-2.5 py-1 rounded-full", PILL[b.status])}>{STATUS_LABEL[b.status]}</span>
        {pathway && <span className="text-xs font-semibold text-indigo-700 bg-indigo-50 px-2 py-1 rounded-full">via {pathway}</span>}
        {uni.source === "WEB" ? (
          <a href={uni.sourceUrl ?? uni.website ?? "#"} target="_blank" rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-gray-700 bg-gray-100 px-2 py-1 rounded-full hover:bg-gray-200">
            Not a partner · website{uni.checkedAt ? `, checked ${formatDate(uni.checkedAt)}` : ""} <ExternalLink size={10} />
          </a>
        ) : (
          <span className="text-[11px] font-semibold text-[#3730A3] bg-[#EEF0FF] px-2 py-1 rounded-full">Partner · {intakeShort}</span>
        )}
        <button type="button" onClick={onToggle} aria-pressed={inShortlist} aria-label={inShortlist ? "Remove from shortlist" : "Add to shortlist"}
          className={cn("ml-auto inline-flex items-center gap-1.5 h-9 px-3 rounded-xl text-[13px] font-semibold border transition-colors",
            inShortlist ? "bg-amber-50 border-amber-200 text-amber-800" : "bg-white border-gray-200 text-gray-700 hover:bg-gray-50")}>
          <Star size={14} className={inShortlist ? "fill-amber-400 text-amber-500" : ""} />{inShortlist ? "Shortlisted" : "Shortlist"}
        </button>
      </div>
      <ul className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-x-4 gap-y-2">
        {b.checks.map((c, i) => (
          <li key={i} className="flex gap-2 text-[13px] leading-snug text-gray-800"><CheckIcon state={c.state} /><span><b className="font-semibold">{c.label}</b> {c.text}</span></li>
        ))}
      </ul>
      {match && uni.source !== "WEB" && (
        <p className={cn("flex items-start gap-2 text-[13px]", match.count ? "text-gray-800" : "text-gray-500")}>
          <BookOpen size={15} className={cn("flex-shrink-0 mt-0.5", match.count ? "text-indigo-600" : "text-gray-400")} aria-hidden="true" />
          {match.count ? (
            <span>
              <button type="button" onClick={onOpen} className="font-semibold text-indigo-700 hover:text-indigo-900">
                {match.count} {level} course{match.count === 1 ? "" : "s"} match “{terms.join(", ")}”
              </button>
              <span className="text-gray-500">: {match.sample.join(", ")}{match.count > match.sample.length ? "…" : ""}</span>
            </span>
          ) : <span>No {level} course matching “{terms.join(", ")}” in the sheet.</span>}
        </p>
      )}
      {result.others.length > 0 && (
        <p className="text-xs text-gray-500">
          Also: {result.others.map((o) => `${PATHWAY_NAMES[o.level] ?? o.column} – ${STATUS_LABEL[o.status].toLowerCase()}`).join(" · ")}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5 pt-3 border-t border-[#EEF0F6] text-[13px] text-gray-600">
        <span>Fee <b className="text-gray-900">{fee}</b></span>
        {prog?.rules.scholarshipMax !== undefined && <span>Scholarship up to <b className="text-gray-900">{gbp(prog.rules.scholarshipMax)}</b></span>}
        {prog?.texts.cas && <span className="truncate max-w-[220px]" title={prog.texts.cas}>CAS <b className="text-gray-900">{prog.texts.cas.split("\n")[0]}</b></span>}
        <button type="button" onClick={onOpen} className="ml-auto font-semibold text-indigo-700 hover:text-indigo-900">
          {uni.source !== "WEB" && nCourses ? `${nCourses} ${level} courses` : "Details"} →
        </button>
      </div>
    </article>
  );
}

const ROWS: [keyof Texts, string][] = [
  ["academic", "Academic"], ["english", "English"], ["waiver", "No-IELTS route"], ["fee", "Fee"],
  ["scholarship", "Scholarship"], ["gap", "Gap"], ["cas", "CAS deposit"],
];

function UniDetail({ uni, result, intake, level, initialQuery, picked, onPickCourse, onClose }: {
  uni: University; result: UniversityResult; intake: string; level: Profile["level"]; initialQuery: string;
  picked: string | null; onPickCourse: (c: string) => void; onClose: () => void;
}) {
  // Opens filtered to the student's interest; "business, computing" matches either word
  const [q, setQ] = useState(initialQuery);
  const qTerms = interestTerms(q);
  const { data, isLoading } = useQuery<{ courses: { id: string; courseName: string; courseLevel: string; campusLocation: string | null }[] }>({
    queryKey: ["assessment-courses", uni.id, intake, level],
    queryFn: () => fetch(`/api/assessment/courses?universityId=${uni.id}&intake=${intake}&level=${level}`).then((r) => r.json()),
    staleTime: 10 * 60_000,
    enabled: uni.source !== "WEB",
  });
  const courses = (data?.courses ?? []).filter((c) => {
    if (!qTerms.length) return !q.trim() || c.courseName.toLowerCase().includes(q.trim().toLowerCase());
    const name = c.courseName.toLowerCase();
    return qTerms.some((t) => name.includes(t));
  });
  const ordered = [result.best, ...result.others].map((r) => uni.programs.find((p) => p.id === r.programId)!).filter(Boolean);
  const today = new Date().toISOString().slice(0, 10);

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            {uni.name}
            {uni.flyerUrl && <a href={uni.flyerUrl} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold text-indigo-700 inline-flex items-center gap-1">Flyer <ExternalLink size={11} /></a>}
          </DialogTitle>
          <p className="text-xs text-gray-500">Sheet tab “{uni.tabName}”{uni.closed && " · marked closed for this intake"}</p>
        </DialogHeader>

        <div className="overflow-x-auto rounded-xl border border-gray-100">
          <table className="w-full text-[13px] leading-relaxed">
            <thead>
              <tr className="text-left text-xs text-gray-600 bg-gray-50">
                <th scope="col" className="px-3 py-2 w-32"></th>
                {ordered.map((p) => <th key={p.id} scope="col" className="px-3 py-2 font-semibold">{p.column}{p.closed && " (closed)"}</th>)}
              </tr>
            </thead>
            <tbody>
              {ROWS.filter(([k]) => ordered.some((p) => p.texts[k])).map(([k, label]) => (
                <tr key={k} className="border-t border-gray-100 align-top">
                  <th scope="row" className="px-3 py-2 text-left text-xs font-semibold text-gray-600">{label}</th>
                  {ordered.map((p) => <td key={p.id} className="px-3 py-2 whitespace-pre-line text-gray-800">{p.texts[k] ?? "–"}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[1fr_300px] gap-5">
          <section className="space-y-2">
            <div className="flex items-center gap-2">
              <h3 className="font-semibold text-gray-900">{level === "UG" ? "Bachelor's" : "Master's"} courses</h3>
              <div className="relative ml-auto w-56">
                <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
                <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search courses…" className="pl-7 h-9" />
              </div>
            </div>
            {uni.source === "WEB" ? (
              <div className="text-sm text-gray-600 rounded-xl border border-gray-100 p-4 space-y-2">
                {ordered.map((p) => p.otherNotes?.Notes ? <p key={p.id} className="whitespace-pre-line"><b className="font-semibold">{p.level === "UG" ? "Bachelor's" : "Master's"}:</b> {p.otherNotes.Notes}</p> : null)}
                <p>
                  Not a partner, so there&apos;s no course list here.{" "}
                  {(uni.website || uni.sourceUrl) && <a href={uni.website ?? uni.sourceUrl!} target="_blank" rel="noopener noreferrer" className="font-semibold text-indigo-700 inline-flex items-center gap-1">See courses on the website <ExternalLink size={11} /></a>}
                </p>
                {uni.sourceUrl && <p className="text-xs text-gray-500">Source: <a href={uni.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline break-all">{uni.sourceUrl}</a>{uni.checkedAt && `, checked ${formatDate(uni.checkedAt)}`}</p>}
              </div>
            ) : isLoading ? <Skeleton className="h-40 rounded-xl" /> : courses.length === 0 ? (
              <p className="text-sm text-gray-500 py-6 text-center">No courses listed for this level.</p>
            ) : (
              <ul className="max-h-80 overflow-y-auto divide-y divide-gray-100 rounded-xl border border-gray-100">
                {courses.map((c) => (
                  <li key={c.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                    <span className="flex-1 text-gray-800">{c.courseName}</span>
                    {c.campusLocation && <span className="text-xs text-gray-500">{c.campusLocation}</span>}
                    <button type="button" onClick={() => onPickCourse(c.courseName)}
                      className={cn("text-xs font-semibold px-2.5 h-8 rounded-lg border", picked === c.courseName ? "bg-amber-50 border-amber-200 text-amber-800" : "border-gray-200 text-gray-700 hover:bg-gray-50")}>
                      {picked === c.courseName ? "Shortlisted" : "Shortlist"}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <aside className="space-y-2">
            <h3 className="font-semibold text-gray-900">Deadlines</h3>
            {uni.deadlines?.length ? (
              <dl className="text-[13px] divide-y divide-gray-100 rounded-xl border border-gray-100">
                {uni.deadlines.map((d, i) => (
                  <div key={i} className="px-3 py-2">
                    <dt className="text-gray-600">{d.label === "Deadline" ? d.text : d.label}</dt>
                    {d.date && <dd className={cn("font-semibold", d.date < today ? "text-rose-700" : "text-gray-900")}>{formatDate(d.date)}{d.date < today && " · passed"}</dd>}
                  </div>
                ))}
              </dl>
            ) : <p className="text-sm text-gray-500">None in the sheet.</p>}
            {uni.notes && <p className="text-xs text-gray-600 bg-gray-50 rounded-lg p-2 whitespace-pre-line">{uni.notes}</p>}
          </aside>
        </div>
      </DialogContent>
    </Dialog>
  );
}
