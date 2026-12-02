import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { Prisma } from "@prisma/client";
import { SessionData, sessionOptions } from "@/lib/session";
import { prisma } from "@/lib/db";
import { sanitizeOverride } from "@/lib/ukSheets/rules";

/**
 * Admin correction for one criteria column.
 * Body: { override?: object | null, reviewed?: boolean }
 * override replaces the previous correction (null removes it); reviewed marks it checked.
 */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getIronSession<SessionData>(request, NextResponse.next(), sessionOptions);
  if (!session.userId || session.role !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { id } = await params;
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid body" }, { status: 400 });

  const data: Prisma.UniversityProgramUpdateInput = {};
  if ("override" in body) {
    if (body.override === null) data.override = Prisma.DbNull;
    else {
      const clean = sanitizeOverride(body.override);
      data.override = Object.keys(clean).length ? (clean as Prisma.InputJsonValue) : Prisma.DbNull;
    }
  }
  if (typeof body.reviewed === "boolean") {
    data.reviewedAt = body.reviewed ? new Date() : null;
    data.reviewedById = body.reviewed ? session.userId : null;
  }
  if (Object.keys(data).length === 0) return NextResponse.json({ error: "Nothing to change" }, { status: 400 });

  try {
    const program = await prisma.universityProgram.update({
      where: { id },
      data,
      select: { id: true, override: true, reviewedAt: true },
    });
    return NextResponse.json({ program });
  } catch {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
}
