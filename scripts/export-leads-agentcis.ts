import { PrismaClient } from "@prisma/client";
import { writeFileSync } from "fs";
import { join } from "path";

const prisma = new PrismaClient();

function splitName(full: string): { first: string; last: string } {
  const parts = (full || "").trim().split(/\s+/);
  if (parts.length === 0) return { first: "", last: "" };
  if (parts.length === 1) return { first: parts[0], last: "" };
  return { first: parts[0], last: parts.slice(1).join(" ") };
}

function csvCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  const s = String(v);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function cleanPhone(p: string | null | undefined): string {
  if (!p) return "";
  const trimmed = String(p).trim();
  if (!trimmed) return "";
  const hasPlus = trimmed.startsWith("+");
  const digits = trimmed.replace(/\D/g, "");
  if (!digits) return "";
  return hasPlus ? `+${digits}` : digits;
}

function fmtDate(d: Date | null | undefined): string {
  if (!d) return "";
  return d.toISOString().slice(0, 10);
}

async function main() {
  const leads = await prisma.lead.findMany({
    where: { isArchived: false },
    include: {
      country: true,
      source: true,
      intake: true,
      branch: true,
      assignedCounsellor: true,
      createdBy: true,
    },
    orderBy: { createdAt: "desc" },
  });

  const headers = [
    "First Name",
    "Last Name",
    "Email",
    "Phone",
    "Mobile",
    "Date of Birth",
    "Gender",
    "Address",
    "City",
    "State",
    "Country",
    "Postal Code",
    "Nationality",
    "Source",
    "Status",
    "Assignee",
    "Added By",
    "Notes",
    "Created Date",
  ];

  const rows: string[] = [headers.join(",")];

  for (const l of leads) {
    const { first, last } = splitName(l.studentName);
    const row = [
      first,
      last,
      l.email ?? "",
      cleanPhone(l.phone),
      cleanPhone(l.phone),
      "",
      "",
      "",
      "",
      "",
      l.country?.name ?? "",
      "",
      "",
      l.source?.name ?? "",
      l.status,
      l.assignedCounsellor?.email ?? "",
      l.createdBy?.email ?? "",
      l.notes ?? "",
      fmtDate(l.createdAt),
    ].map(csvCell);
    rows.push(row.join(","));
  }

  const outPath = join(process.cwd(), "leads-agentcis-export-v2.csv");
  writeFileSync(outPath, "﻿" + rows.join("\r\n"), "utf8");
  console.log(`Exported ${leads.length} leads → ${outPath}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
