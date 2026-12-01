// Shared pipeline stage definitions — safe to import from client and server code.

/** Successful outcomes */
export const WON_STATUSES = ["VISA_GRANTED", "ENROLLED", "IN_CLASS", "COMPLETED", "CONFIRMED"] as const;

/** Dead / lost leads */
export const LOST_STATUSES = ["NOT_INTERESTED", "NOT_ELIGIBLE", "CLOSED", "DROPPED", "NO_SHOW"] as const;

/** Leads that no longer need follow-ups (also used by the follow-up reminder cron) */
export const FOLLOWUP_EXCLUDED_STATUSES = [
  "CLOSED", "NOT_INTERESTED", "NOT_ELIGIBLE", "ENROLLED", "VISA_GRANTED", "COMPLETED", "DROPPED", "NO_SHOW",
] as const;

export type LeadStage = "new" | "stale" | "due_today" | "overdue" | "in_process" | "won" | "lost";

/** A NEW lead nobody has touched for this long is flagged as "Untouched" */
export const STALE_NEW_HOURS = 48;

export const LEAD_STAGES: { key: LeadStage; label: string; color: string }[] = [
  { key: "new",        label: "New",           color: "blue" },
  { key: "stale",      label: "Untouched 48h+", color: "orange" },
  { key: "due_today",  label: "Follow-up today", color: "amber" },
  { key: "overdue",    label: "Overdue",       color: "red" },
  { key: "in_process", label: "In process",    color: "violet" },
  { key: "won",        label: "Won",           color: "green" },
  { key: "lost",       label: "Lost",          color: "gray" },
];

export function isLeadStage(v: string | null | undefined): v is LeadStage {
  return !!v && LEAD_STAGES.some((s) => s.key === v);
}

/** Study-abroad pipeline order, used for the dashboard funnel */
export const PIPELINE_STEPS: { label: string; statuses: string[] }[] = [
  { label: "New",          statuses: ["NEW"] },
  { label: "Contacted",    statuses: ["CONTACTED", "FOLLOW_UP", "NO_RESPONSE", "FUTURE_INTAKE"] },
  { label: "Counselling",  statuses: ["COUNSELLING_BOOKED", "COUNSELLING_COMPLETED", "INTERESTED"] },
  { label: "Documents",    statuses: ["DOCUMENT_COLLECTION"] },
  { label: "Application",  statuses: ["APPLICATION_STARTED", "APPLICATION_SUBMITTED", "OFFER_RECEIVED"] },
  { label: "Visa",         statuses: ["VISA_PROCESS"] },
  { label: "Visa granted", statuses: ["VISA_GRANTED", "ENROLLED"] },
];
