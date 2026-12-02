import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { SessionData, sessionOptions } from "@/lib/session";
import { prisma } from "@/lib/db";
import { interestTerms } from "@/lib/ukSheets/assess";

const ROLES = ["ADMIN", "COUNSELLOR", "RECEPTIONIST"];

/**
 * How many courses each university offers that match the student's interest.
 * ?intake=JAN_2027 &level=UG|PG &q=Business, Computing
 * Returns { matches: { [universityId]: { count, sample: string[] } } } in one query.
 */
export async function GET(request: NextRequest) {
  const session = await getIronSession<SessionData>(request, NextResponse.next(), sessionOptions);
  if (!session.userId || !ROLES.includes(session.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const sp = new URL(request.url).searchParams;
  const intake = sp.get("intake") || "";
  const level = sp.get("level") === "UG" ? "UG" : "PG";
  const terms = interestTerms(sp.get("q") || "");
  if (!intake || terms.length === 0) return NextResponse.json({ terms, matches: {} });

  // ILIKE ANY: a course matches when its name contains any of the terms
  const patterns = terms.map((t) => `%${t.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
  const rows = await prisma.$queryRaw<{ universityId: string; count: number; sample: string[] }[]>`
    SELECT c."universityId",
           count(*)::int AS count,
           (array_agg(c."courseName" ORDER BY c."courseName"))[1:3] AS sample
    FROM "UniversityCourse" c
    WHERE c.source = 'SHEET' AND c.intake = ${intake} AND c."courseLevel" = ${level}
      AND c."courseName" ILIKE ANY(${patterns})
    GROUP BY c."universityId"`;

  const matches: Record<string, { count: number; sample: string[] }> = {};
  for (const r of rows) matches[r.universityId] = { count: r.count, sample: r.sample ?? [] };
  return NextResponse.json({ terms, matches });
}
