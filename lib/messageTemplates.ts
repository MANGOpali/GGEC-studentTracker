// WhatsApp message templates, filled from the lead's own data.
import { format } from "date-fns";

export interface TemplateContext {
  studentName: string;
  staffName: string;
  leadType: string;
  programme: string;           // e.g. "IELTS Class", "study in Australia"
  nextFollowUpAt?: string | null;
  shift?: { name: string; startTime: string; endTime: string } | null;
  balance?: number | null;     // outstanding fee
  missingDocs?: string[];      // study-abroad checklist gaps
}

export interface MessageTemplate {
  key: string;
  label: string;
  applies: (c: TemplateContext) => boolean;
  build: (c: TemplateContext) => string;
}

const ORG = "Global Gate Educational Consultancy";
const first = (name: string) => name.trim().split(/\s+/)[0] || name;

export const MESSAGE_TEMPLATES: MessageTemplate[] = [
  {
    key: "first_contact",
    label: "First contact",
    applies: () => true,
    build: (c) =>
      `Namaste ${first(c.studentName)}, this is ${c.staffName} from ${ORG}. Thank you for your enquiry about ${c.programme}. ` +
      `When would be a good time for a quick call?`,
  },
  {
    key: "missed_call",
    label: "Tried calling you",
    applies: () => true,
    build: (c) =>
      `Namaste ${first(c.studentName)}, we tried calling you today about ${c.programme}. ` +
      `Please call us back or reply here whenever convenient. — ${c.staffName}, ${ORG}`,
  },
  {
    key: "appointment",
    label: "Appointment reminder",
    applies: (c) => !!c.nextFollowUpAt && new Date(c.nextFollowUpAt) > new Date(),
    build: (c) =>
      `Namaste ${first(c.studentName)}, a reminder of your appointment with ${ORG} on ` +
      `${format(new Date(c.nextFollowUpAt!), "EEEE d MMM 'at' h:mm a")}. Reply here if you need to reschedule. — ${c.staffName}`,
  },
  {
    key: "documents",
    label: "Documents needed",
    applies: (c) => c.leadType === "STUDY_ABROAD" && (c.missingDocs?.length ?? 0) > 0,
    build: (c) =>
      `Namaste ${first(c.studentName)}, to move your application forward please send or bring these documents:\n` +
      c.missingDocs!.map((d) => `• ${d}`).join("\n") +
      `\n\nThank you! — ${c.staffName}, ${ORG}`,
  },
  {
    key: "class_schedule",
    label: "Class schedule",
    applies: (c) => (c.leadType === "IELTS_CLASS" || c.leadType === "PTE_CLASS") && !!c.shift,
    build: (c) =>
      `Namaste ${first(c.studentName)}, your ${c.programme} is in the ${c.shift!.name} shift, ` +
      `${c.shift!.startTime}–${c.shift!.endTime}. Please arrive 5 minutes early. See you in class! — ${ORG}`,
  },
  {
    key: "missed_class",
    label: "Missed class",
    applies: (c) => c.leadType === "IELTS_CLASS" || c.leadType === "PTE_CLASS",
    build: (c) =>
      `Namaste ${first(c.studentName)}, we missed you in today's ${c.programme}` +
      `${c.shift ? ` (${c.shift.startTime}–${c.shift.endTime})` : ""}. Is everything okay? ` +
      `Please let us know if you need help catching up. — ${c.staffName}, ${ORG}`,
  },
  {
    key: "fee_reminder",
    label: "Fee reminder",
    applies: (c) => (c.balance ?? 0) > 0,
    build: (c) =>
      `Namaste ${first(c.studentName)}, a friendly reminder that NPR ${Math.round(c.balance!).toLocaleString()} ` +
      `is pending for your ${c.programme}. You can pay at the front desk or reply here for bank details. — ${ORG}`,
  },
];

/** International number for wa.me — Nepali 10-digit mobiles get the 977 prefix. */
export function whatsappNumber(phone: string): string {
  const d = phone.replace(/\D/g, "");
  return d.length === 10 ? `977${d}` : d;
}

export function whatsappLink(phone: string, text?: string): string {
  return `https://wa.me/${whatsappNumber(phone)}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}
