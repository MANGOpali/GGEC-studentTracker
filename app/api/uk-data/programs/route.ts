import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { Prisma } from "@prisma/client";
import { SessionData, sessionOptions } from "@/lib/session";
import { prisma } from "@/lib/db";

/**
 * Criteria columns for the admin review screen.
 * ?intake=JAN_2027 &filter=review|all &search=text
 * At most a few hundred rows per intake, so everything comes back in one response.
 */
export async function GET(request: NextRequest) {
  const session = await getIronSession<SessionData>(request, NextResponse.next(), sessionOptions);
  if (!session.userId || session.role !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const sp = new URL(request.url).searchParams;
  const intake = sp.get("intake") || "";
  const filter = sp.get("filter") === "all" ? "all" : "review";
  const search = (sp.get("search") || "").trim();

  const where: Prisma.UniversityProgramWhereInput = {
    ...(intake ? { intakeRef: { intake } } : {}),
    ...(filter === "review" ? { reviewedAt: null, NOT: { reviewReasons: { isEmpty: true } } } : {}),
    ...(search ? { intakeRef: { ...(intake ? { intake } : {}), university: { name: { contains: search, mode: "insensitive" } } } } : {}),
  };

  const programs = await prisma.universityProgram.findMany({
    where,
    orderBy: [{ intakeRef: { university: { name: "asc" } } }, { column: "asc" }],
    select: {
      id: true, column: true, level: true, closed: true,
      academicText: true, englishText: true, waiverText: true, feeText: true, scholarshipText: true, gapText: true, casText: true,
      otherNotes: true, rules: true, override: true, reviewReasons: true, reviewedAt: true,
      intakeRef: { select: { intake: true, tabName: true, flyerUrl: true, university: { select: { id: true, name: true } } } },
    },
  });

  return NextResponse.json({ programs });
}
