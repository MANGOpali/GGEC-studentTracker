"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { RefreshCw, ExternalLink, Search, X, AlertTriangle, Check, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/use-toast";
import { cn } from "@/lib/utils";
import { mergeRules, type Rules } from "@/lib/ukSheets/rules";
import WebUniversities from "./WebUniversities";

type SheetRow = {
  id: string | null; intake: string; label: string; sheetUrl: string; saved: boolean;
  lastSyncedAt: string | null; lastError: string | null;
  lastStats: { warnings?: string[]; ms?: number } | null;
  counts: { universities: number; programs: number; review: number; courses: number } | null;
};
type Program = {
  id: string; column: string; level: string; closed: boolean;
  academicText: string | null; englishText: string | null; waiverText: string | null; feeText: string | null;
  scholarshipText: string | null; gapText: string | null; casText: string | null;
  rules: Rules; override: Partial<Rules> | null; reviewReasons: string[]; reviewedAt: string | null;
  intakeRef: { intake: string; tabName: string; flyerUrl: string | null; university: { id: string; name: string } };
};

const LEVEL_LABEL: Record<string, string> = {
  UG: "Bachelor's", PG: "Master's", FOUNDATION: "Foundation", IYO: "Year one", PRE_MASTERS: "Pre-masters", TOP_UP: "Top-up", OTHER: "Other",
};
const SCHOOL = ["UG", "FOUNDATION", "IYO"];

export default function UniversityDataClient() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [syncing, setSyncing] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState({ label: "", sheetUrl: "" });
  const [filter, setFilter] = useState<"review" | "all">("review");
  const [intake, setIntake] = useState("");
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");

  useEffect(() => { const t = setTimeout(() => setQ(search.trim()), 300); return () => clearTimeout(t); }, [search]);

  const { data: sheetData, isLoading: sheetsLoading } = useQuery<{ sheets: SheetRow[] }>({
    queryKey: ["uk-data"],
    queryFn: () => fetch("/api/uk-data").then((r) => r.json()),
  });
  const sheets = sheetData?.sheets ?? [];

  const params = new URLSearchParams({ filter });
  if (intake) params.set("intake", intake);
  if (q) params.set("search", q);
  const { data: progData, isLoading: progLoading } = useQuery<{ programs: Program[] }>({
    queryKey: ["uk-programs", filter, intake, q],
    queryFn: () => fetch(`/api/uk-data/programs?${params}`).then((r) => r.json()),
    placeholderData: (prev) => prev,
  });
  const programs = progData?.programs ?? [];

  async function sync(s: SheetRow) {
    setSyncing(s.intake);
    try {
      const res = await fetch("/api/uk-data/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(s.saved ? { intake: s.intake } : { intake: s.intake, label: s.label, sheetUrl: s.sheetUrl }),
      });
      const d = await res.json();
      if (!res.ok) { toast({ variant: "destructive", title: "Sync failed", description: d.error }); return; }
      const st = d.stats;
      toast({
        title: `${s.label} synced`,
        description: `${st.universities} universities, ${st.programs} criteria columns (${st.changedPrograms} changed), ${st.courses} courses. ${st.needsReview} need a check.`,
      });
    } finally {
      setSyncing(null);
      qc.invalidateQueries({ queryKey: ["uk-data"] });
      qc.invalidateQueries({ queryKey: ["uk-programs"] });
    }
  }

  async function saveSheet(s: SheetRow) {
    const res = await fetch("/api/uk-data", {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ intake: s.intake, ...draft }),
    });
    const d = await res.json();
    if (!res.ok) { toast({ variant: "destructive", title: "Could not save", description: d.error }); return; }
    setEditing(null);
    qc.invalidateQueries({ queryKey: ["uk-data"] });
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[28px] sm:text-[30px] leading-tight font-extrabold tracking-tight text-[#14162B]">University data</h1>
        <p className="text-sm text-gray-500 mt-0.5">UK partner universities from the intake sheets. Synced every night, or now with the button.</p>
      </div>

      {/* Sheets */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {sheetsLoading ? [1, 2].map((i) => <Skeleton key={i} className="h-44 rounded-[22px]" />) : sheets.map((s) => (
          <section key={s.intake} className="bg-white rounded-[22px] p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="font-bold text-gray-900">{s.label}</h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  {s.lastSyncedAt ? `Synced ${formatDistanceToNow(new Date(s.lastSyncedAt), { addSuffix: true })}` : "Not synced yet"}
                  {" · "}
                  <a href={s.sheetUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 text-indigo-600 hover:underline">Open sheet <ExternalLink size={11} /></a>
                </p>
              </div>
              <div className="flex gap-2 flex-shrink-0">
                <Button variant="outline" size="sm" className="h-9" onClick={() => { setEditing(editing === s.intake ? null : s.intake); setDraft({ label: s.label, sheetUrl: s.sheetUrl }); }}>
                  <Pencil size={13} className="mr-1" />Edit
                </Button>
                <Button size="sm" className="h-9" onClick={() => sync(s)} disabled={!!syncing}>
                  <RefreshCw size={13} className={cn("mr-1", syncing === s.intake && "animate-spin")} />
                  {syncing === s.intake ? "Syncing…" : "Sync now"}
                </Button>
              </div>
            </div>

            {editing === s.intake && (
              <div className="grid grid-cols-1 sm:grid-cols-[160px_1fr_auto] gap-2 items-end">
                <label className="text-xs text-gray-500 space-y-1">Name<Input value={draft.label} onChange={(e) => setDraft({ ...draft, label: e.target.value })} className="h-9" /></label>
                <label className="text-xs text-gray-500 space-y-1">Google Sheets link<Input value={draft.sheetUrl} onChange={(e) => setDraft({ ...draft, sheetUrl: e.target.value })} className="h-9" /></label>
                <Button size="sm" className="h-9" onClick={() => saveSheet(s)}>Save</Button>
              </div>
            )}

            <div className="grid grid-cols-4 gap-2">
              {[
                ["Universities", s.counts?.universities],
                ["Criteria columns", s.counts?.programs],
                ["Courses", s.counts?.courses],
                ["Need a check", s.counts?.review],
              ].map(([label, n]) => (
                <div key={label as string} className="rounded-xl bg-[#F4F5FB] px-3 py-2">
                  <p className={cn("text-lg font-bold tabular-nums", label === "Need a check" && (n as number) > 0 ? "text-amber-700" : "text-gray-900")}>{n ?? "–"}</p>
                  <p className="text-[11px] text-gray-500">{label}</p>
                </div>
              ))}
            </div>
            {syncing === s.intake && <p className="text-xs text-gray-500">Reading every tab of the sheet. This takes up to a minute.</p>}
            {s.lastError && <p className="text-xs text-rose-700 bg-rose-50 rounded-lg px-3 py-2">Last sync failed: {s.lastError}</p>}
            {!!s.lastStats?.warnings?.length && (
              <details className="text-xs text-gray-600">
                <summary className="cursor-pointer text-amber-700">{s.lastStats.warnings.length} note{s.lastStats.warnings.length === 1 ? "" : "s"} from the last sync</summary>
                <ul className="mt-1 list-disc pl-5 space-y-0.5">{s.lastStats.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
              </details>
            )}
          </section>
        ))}
      </div>

      <WebUniversities />

      {/* Review */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-bold text-gray-900 mr-2">Entry criteria</h2>
          <div className="flex gap-1 p-1 rounded-xl bg-[#E9EBF4]">
            {(["review", "all"] as const).map((f) => (
              <button key={f} onClick={() => setFilter(f)}
                className={cn("h-8 px-3 rounded-lg text-[13px] font-semibold", filter === f ? "bg-white text-[#3730A3] shadow-sm" : "text-[#6B7085]")}>
                {f === "review" ? "Need a check" : "All"}
              </button>
            ))}
          </div>
          <select value={intake} onChange={(e) => setIntake(e.target.value)} className="h-9 rounded-lg border border-gray-200 bg-white px-2 text-sm" aria-label="Intake">
            <option value="">All intakes</option>
            {sheets.map((s) => <option key={s.intake} value={s.intake}>{s.label}</option>)}
          </select>
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search university…" className="pl-8 h-9 bg-white" />
            {search && <button onClick={() => setSearch("")} aria-label="Clear search" className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400"><X size={13} /></button>}
          </div>
        </div>
        <p className="text-xs text-gray-500">
          Left: the sheet&apos;s words. Right: what the app understood. Fix anything wrong and save; your fixes stay through later syncs.
          A column you haven&apos;t checked still shows to counsellors, marked “check manually” where it couldn&apos;t be read.
        </p>

        {progLoading && !progData ? (
          <div className="space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-56 rounded-[22px]" />)}</div>
        ) : programs.length === 0 ? (
          <div className="bg-white rounded-[22px] py-12 text-center text-sm text-gray-500">
            {sheets.every((s) => !s.lastSyncedAt) ? "Sync a sheet to see its universities here." : filter === "review" ? "Nothing needs a check." : "No criteria match."}
          </div>
        ) : (
          <div className="space-y-3">
            {programs.map((p) => <ProgramCard key={p.id} program={p} />)}
          </div>
        )}
      </section>
    </div>
  );
}

// ── One criteria column ─────────────────────────────────────────────────────────
type Field = { section: keyof Rules | "ielts" | "pte"; key: string; label: string; kind: "num" | "bool" | "tri"; step?: string };
const SCHOOL_FIELDS: Field[] = [
  { section: "academic", key: "gpaMin", label: "12th GPA from", kind: "num", step: "0.01" },
  { section: "academic", key: "gpaMax", label: "12th GPA up to", kind: "num", step: "0.01" },
  { section: "academic", key: "percentMin", label: "12th % from", kind: "num" },
  { section: "academic", key: "mathsGpaMin", label: "Maths GPA from", kind: "num", step: "0.1" },
];
const BACHELOR_FIELDS: Field[] = [
  { section: "academic", key: "bachelor4yrPercentMin", label: "4-year degree % from", kind: "num" },
  { section: "academic", key: "bachelor3yrPercentMin", label: "3-year degree % from", kind: "num" },
  { section: "academic", key: "bachelorPercentMax", label: "Degree % below", kind: "num" },
  { section: "academic", key: "bachelorGpaMin", label: "Degree CGPA from", kind: "num", step: "0.01" },
  { section: "academic", key: "threeYearAccepted", label: "3-year degree accepted", kind: "tri" },
  { section: "academic", key: "anyPercent", label: "Any %", kind: "bool" },
];
const COMMON_FIELDS: Field[] = [
  { section: "ielts", key: "overall", label: "IELTS overall", kind: "num", step: "0.5" },
  { section: "ielts", key: "band", label: "IELTS each band", kind: "num", step: "0.5" },
  { section: "pte", key: "overall", label: "PTE overall", kind: "num" },
  { section: "pte", key: "band", label: "PTE each band", kind: "num" },
  { section: "english", key: "varies", label: "Score varies by course", kind: "bool" },
  { section: "waiver", key: "available", label: "No-IELTS route", kind: "tri" },
  { section: "waiver", key: "englishGpaMin", label: "12th English GPA from", kind: "num", step: "0.1" },
  { section: "waiver", key: "moi", label: "MOI accepted", kind: "bool" },
  { section: "gap", key: "maxYears", label: "Gap up to (years)", kind: "num" },
  { section: "gap", key: "fromYear", label: "Passed out from (year)", kind: "num" },
  { section: "fee", key: "min", label: "Fee from (£)", kind: "num" },
  { section: "fee", key: "max", label: "Fee up to (£)", kind: "num" },
];

type Val = number | boolean | null | undefined;
function getVal(r: Rules, f: Field): Val {
  if (f.section === "ielts" || f.section === "pte") return (r.english[f.section] as Record<string, Val> | undefined)?.[f.key] ?? undefined;
  return ((r[f.section] as Record<string, Val> | undefined) ?? {})[f.key];
}

function ProgramCard({ program: p }: { program: Program }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const school = SCHOOL.includes(p.level);
  const fields = useMemo(() => [...(school ? SCHOOL_FIELDS : p.level === "PG" || p.level === "PRE_MASTERS" ? BACHELOR_FIELDS : []), ...COMMON_FIELDS], [school, p.level]);
  const effective = useMemo(() => mergeRules(p.rules, p.override), [p.rules, p.override]);
  const initial = useMemo(() => Object.fromEntries(fields.map((f) => [`${f.section}.${f.key}`, getVal(effective, f)])), [fields, effective]);
  const [form, setForm] = useState<Record<string, Val>>(initial);
  const [saving, setSaving] = useState(false);
  useEffect(() => setForm(initial), [initial]);
  const dirty = fields.some((f) => form[`${f.section}.${f.key}`] !== initial[`${f.section}.${f.key}`]);

  /** Fields that differ from what the sheet says become the override (null = cleared) */
  function buildOverride(): Record<string, unknown> | null {
    const o: Record<string, Record<string, unknown>> = {};
    for (const f of fields) {
      const v = form[`${f.section}.${f.key}`];
      const read = getVal(p.rules, f);
      if ((v ?? null) === (read ?? null)) continue;
      if (f.section === "ielts" || f.section === "pte") {
        const overall = form[`${f.section}.overall`];
        const band = form[`${f.section}.band`];
        o.english ??= {};
        o.english[f.section] = typeof overall === "number" ? { overall, band: typeof band === "number" ? band : null } : null;
      } else {
        o[f.section] ??= {};
        o[f.section][f.key] = v ?? null;
      }
    }
    return Object.keys(o).length ? o : null;
  }

  async function save(body: Record<string, unknown>, done: string) {
    setSaving(true);
    try {
      const res = await fetch(`/api/uk-data/programs/${p.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const d = await res.json();
      if (!res.ok) { toast({ variant: "destructive", title: "Could not save", description: d.error }); return; }
      toast({ title: done });
      qc.invalidateQueries({ queryKey: ["uk-programs"] });
      qc.invalidateQueries({ queryKey: ["uk-data"] });
    } finally { setSaving(false); }
  }

  const texts: [string, string | null][] = [
    ["Academic", p.academicText], ["English", p.englishText], ["No-IELTS route", p.waiverText],
    ["Fee", p.feeText], ["Scholarship", p.scholarshipText], ["Gap", p.gapText],
  ];

  return (
    <article className="bg-white rounded-[22px] p-5 space-y-4">
      <header className="flex flex-wrap items-center gap-2">
        <h3 className="font-bold text-gray-900">{p.intakeRef.university.name}</h3>
        <span className="text-xs font-semibold bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded-full">{LEVEL_LABEL[p.level] ?? p.level}</span>
        <span className="text-xs text-gray-500">{p.column} · tab “{p.intakeRef.tabName}” · {p.intakeRef.intake.replace("_", " ")}</span>
        {p.closed && <span className="text-xs font-semibold bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full">Closed</span>}
        {p.reviewedAt
          ? <span className="ml-auto text-xs font-semibold text-emerald-700 flex items-center gap-1"><Check size={13} />Checked</span>
          : p.reviewReasons.length > 0 && <span className="ml-auto text-xs font-semibold text-amber-700 flex items-center gap-1"><AlertTriangle size={13} />Needs a check</span>}
      </header>
      {p.reviewReasons.length > 0 && !p.reviewedAt && (
        <ul className="flex flex-wrap gap-1.5">
          {p.reviewReasons.map((r) => <li key={r} className="text-xs bg-amber-50 text-amber-800 px-2 py-1 rounded-lg">{r}</li>)}
        </ul>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <dl className="space-y-2 text-[13px]">
          {texts.filter(([, t]) => t).map(([label, t]) => (
            <div key={label}>
              <dt className="text-[11px] font-semibold text-gray-500 uppercase tracking-wide">{label}</dt>
              <dd className="text-gray-800 whitespace-pre-line leading-relaxed">{t}</dd>
            </div>
          ))}
        </dl>

        <div className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {fields.map((f) => {
              const k = `${f.section}.${f.key}`;
              const v = form[k];
              const changed = v !== initial[k];
              if (f.kind === "num") {
                return (
                  <label key={k} className="text-[11px] text-gray-500 space-y-1">
                    <span className={cn(changed && "text-indigo-700 font-semibold")}>{f.label}</span>
                    <Input type="number" step={f.step ?? "1"} value={typeof v === "number" ? v : ""} className="h-9"
                      onChange={(e) => setForm({ ...form, [k]: e.target.value === "" ? null : Number(e.target.value) })} />
                  </label>
                );
              }
              if (f.kind === "tri") {
                return (
                  <label key={k} className="text-[11px] text-gray-500 space-y-1">
                    <span className={cn(changed && "text-indigo-700 font-semibold")}>{f.label}</span>
                    <select value={v === true ? "yes" : v === false ? "no" : ""} className="w-full h-9 rounded-md border border-input bg-white px-2 text-sm"
                      onChange={(e) => setForm({ ...form, [k]: e.target.value === "yes" ? true : e.target.value === "no" ? false : null })}>
                      <option value="">Not stated</option><option value="yes">Yes</option><option value="no">No</option>
                    </select>
                  </label>
                );
              }
              return (
                <label key={k} className="flex items-center gap-2 text-[13px] text-gray-700 h-9 self-end">
                  <input type="checkbox" checked={v === true} onChange={(e) => setForm({ ...form, [k]: e.target.checked ? true : null })} className="h-4 w-4" />
                  <span className={cn(changed && "text-indigo-700 font-semibold")}>{f.label}</span>
                </label>
              );
            })}
          </div>
          <div className="flex flex-wrap gap-2 justify-end">
            {p.override && (
              <Button variant="ghost" size="sm" disabled={saving} onClick={() => save({ override: null }, "Back to what the sheet says")}>Undo my fixes</Button>
            )}
            {dirty ? (
              <Button size="sm" disabled={saving} onClick={() => save({ override: buildOverride(), reviewed: true }, "Saved and marked checked")}>Save and mark checked</Button>
            ) : !p.reviewedAt ? (
              <Button size="sm" variant="outline" disabled={saving} onClick={() => save({ reviewed: true }, "Marked checked")}><Check size={13} className="mr-1" />Looks right</Button>
            ) : null}
          </div>
        </div>
      </div>
    </article>
  );
}
