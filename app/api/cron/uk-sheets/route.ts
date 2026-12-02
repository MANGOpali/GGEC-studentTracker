import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { syncUkSheet } from "@/services/ukSheetSync";

export const maxDuration = 300;

/** Nightly: re-read every saved partner UK sheet so counsellors see the team's latest edits. */
export async function GET(request: NextRequest) {
  // Vercel Cron sends "Authorization: Bearer <CRON_SECRET>"
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // New universities need an owner: the first active admin
  const admin = await prisma.user.findFirst({ where: { role: "ADMIN", isActive: true }, orderBy: { createdAt: "asc" }, select: { id: true } });
  if (!admin) return NextResponse.json({ error: "No active admin" }, { status: 500 });

  const sheets = await prisma.universitySheet.findMany({ select: { intake: true } });
  const results: Record<string, unknown> = {};
  for (const s of sheets) {
    try {
      const stats = await syncUkSheet(s.intake, admin.id);
      results[s.intake] = { ok: true, programs: stats.programs, changed: stats.changedPrograms, courses: stats.courses };
    } catch (e) {
      results[s.intake] = { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  }
  return NextResponse.json({ results });
}
