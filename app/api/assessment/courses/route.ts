import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { SessionData, sessionOptions } from "@/lib/session";
import { prisma } from "@/lib/db";

const ROLES = ["ADMIN", "COUNSELLOR", "RECEPTIONIST"];

/**
 * Courses of one university for one intake and level, loaded when a counsellor opens it.
 * ?universityId= &intake=JAN_2027 &level=UG|PG &q=search
 * Without universityId, searches course names across all universities (for "Course interest").
 */
export async function GET(request: NextRequest) {
  const session = await getIronSession<SessionData>(request, NextResponse.next(), sessionOptions);
  if (!session.userId || !ROLES.includes(session.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const sp = new URL(request.url).searchParams;
  const universityId = sp.get("universityId") || undefined;
  const intake = sp.get("intake") || undefined;
  const level = sp.get("level");
  const q = (sp.get("q") || "").trim();
  if (!universityId && q.length < 2) return NextResponse.json({ courses: [] });

  const courses = await prisma.universityCourse.findMany({
    where: {
      source: "SHEET",
      ...(universityId ? { universityId } : {}),
      ...(intake ? { intake } : {}),
      ...(level === "UG" || level === "PG" ? { courseLevel: level } : {}),
      ...(q ? { courseName: { contains: q, mode: "insensitive" as const } } : {}),
    },
    select: { id: true, courseName: true, courseLevel: true, campusLocation: true, universityId: true },
    orderBy: { courseName: "asc" },
    take: universityId ? 500 : 2000,
  });
  return NextResponse.json({ courses });
}
