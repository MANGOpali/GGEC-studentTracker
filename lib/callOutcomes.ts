// Shared between the Log Call dialog (client) and the call API (server).

export const CALL_OUTCOMES = [
  { key: "ANSWERED",     label: "Answered",      followUpDays: 3 },
  { key: "NO_ANSWER",    label: "No answer",     followUpDays: 1 },
  { key: "BUSY",         label: "Busy / call back", followUpDays: 1 },
  { key: "SWITCHED_OFF", label: "Switched off",  followUpDays: 1 },
  { key: "WRONG_NUMBER", label: "Wrong number",  followUpDays: 0 },
] as const;

export type CallOutcome = (typeof CALL_OUTCOMES)[number]["key"];

export const CALL_OUTCOME_LABELS: Record<string, string> = Object.fromEntries(
  CALL_OUTCOMES.map((o) => [o.key, o.label]),
);
