// Shared university-application constants (client + server).

export const APPLICATION_STATUSES = [
  { key: "PREPARING",           label: "Preparing",          cls: "bg-gray-100 text-gray-700" },
  { key: "APPLIED",             label: "Applied",            cls: "bg-blue-100 text-blue-700" },
  { key: "CONDITIONAL_OFFER",   label: "Conditional offer",  cls: "bg-amber-100 text-amber-700" },
  { key: "UNCONDITIONAL_OFFER", label: "Unconditional offer", cls: "bg-emerald-100 text-emerald-700" },
  { key: "DEPOSIT_PAID",        label: "Deposit paid",       cls: "bg-teal-100 text-teal-700" },
  { key: "CAS_COE_ISSUED",      label: "CAS / CoE / I-20 issued", cls: "bg-green-100 text-green-800" },
  { key: "REJECTED",            label: "Rejected",           cls: "bg-red-100 text-red-700" },
  { key: "WITHDRAWN",           label: "Withdrawn",          cls: "bg-gray-200 text-gray-600" },
] as const;

export type ApplicationStatusKey = (typeof APPLICATION_STATUSES)[number]["key"];

export const APPLICATION_STATUS_KEYS = APPLICATION_STATUSES.map((s) => s.key) as [ApplicationStatusKey, ...ApplicationStatusKey[]];

export const APPLICATION_STATUS_LABEL: Record<string, string> = Object.fromEntries(
  APPLICATION_STATUSES.map((s) => [s.key, s.label]),
);
