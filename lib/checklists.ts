// Study-abroad document checklists. Items whose name matches an upload "docType"
// are ticked automatically when that document is uploaded; the rest are ticked by hand.

const BASE = [
  "Passport",
  "Academic Transcripts",
  "English Test Result",
  "CV / Resume",
  "SOP / Personal Statement",
  "Recommendation Letter",
  "Financial Documents",
  "Offer Letter",
  "Visa Documents",
];

const BY_COUNTRY: { match: RegExp; extra: string[] }[] = [
  { match: /\b(uk|united kingdom|england|britain|scotland)\b/i, extra: ["TB Test Certificate", "CAS Letter"] },
  { match: /australia/i, extra: ["GS / GTE Statement", "OSHC Insurance", "CoE"] },
  { match: /canada/i, extra: ["GIC Certificate", "Medical Exam", "Letter of Acceptance"] },
  { match: /\b(usa|us|united states|america)\b/i, extra: ["I-20", "SEVIS Fee Receipt", "DS-160 Confirmation"] },
  { match: /new zealand|\bnz\b/i, extra: ["Medical & X-ray", "Police Clearance"] },
  { match: /japan/i, extra: ["Certificate of Eligibility", "Japanese Language Certificate"] },
  { match: /korea/i, extra: ["Bank Statement (Korea format)", "Health Insurance"] },
];

export function checklistFor(countryName: string | null | undefined): string[] {
  const extra = countryName ? BY_COUNTRY.find((c) => c.match.test(countryName))?.extra ?? [] : [];
  return [...BASE, ...extra];
}
