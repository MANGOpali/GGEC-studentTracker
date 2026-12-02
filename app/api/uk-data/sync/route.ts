import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { SessionData, sessionOptions } from "@/lib/session";
import { prisma } from "@/lib/db";
import { syncUkSheet, sheetIdFrom } from "@/services/ukSheetSync";

export const maxDuration = 300;

/**
 * Sync one intake's sheet now (admin only). Body: { intake, label?, sheetUrl? }.
 * label/sheetUrl save the sheet first, so the first sync of a default sheet needs one click.
 */
export async function POST(request: NextRequest) {
  const session = await getIronSession<SessionData>(request, NextResponse.next(), sessionOptions);
  if (!session.userId || session.role !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = await request.json().catch(() => null);
  const intake = typeof body?.intake === "string" ? body.intake.trim().toUpperCase() : "";
  if (!intake) return NextResponse.json({ error: "Which intake?" }, { status: 400 });

  if (typeof body?.sheetUrl === "string" && typeof body?.label === "string") {
    if (!sheetIdFrom(body.sheetUrl)) return NextResponse.json({ error: "Paste the Google Sheets link" }, { status: 400 });
    await prisma.universitySheet.upsert({
      where: { intake },
      create: { intake, label: body.label.trim(), sheetUrl: body.sheetUrl.trim() },
      update: {},
    });
  }

  try {
    const stats = await syncUkSheet(intake, session.userId);
    return NextResponse.json({ stats });
  } catch (e) {
    console.error("UK sheet sync failed:", e);
    return NextResponse.json({ error: e instanceof Error ? e.message : "Sync failed" }, { status: 500 });
  }
}
