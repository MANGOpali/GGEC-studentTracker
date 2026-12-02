import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { SessionData, sessionOptions } from "@/lib/session";
import { prisma } from "@/lib/db";
import type { Rules } from "@/lib/ukSheets/rules";
import { fromRules, saveWebUniversity, webUniversitySchema, WEB_INTAKE } from "@/services/webUniversities";

async function admin(request: NextRequest) {
  const s = await getIronSession<SessionData>(request, NextResponse.next(), sessionOptions);
  return s.userId && s.role === "ADMIN" ? s : null;
}

/** Non-partner UK universities entered from official websites, as form data */
export async function GET(request: NextRequest) {
  if (!(await admin(request))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const rows = await prisma.university.findMany({
    where: { source: "WEB", isActive: true },
    orderBy: { name: "asc" },
    select: {
      id: true, name: true, city: true, website: true, sourceUrl: true, checkedAt: true,
      intakes: { where: { intake: WEB_INTAKE }, select: { programs: { select: { level: true, rules: true, otherNotes: true, scholarshipText: true } } } },
    },
  });
  const universities = rows.map((u) => {
    const progs = u.intakes[0]?.programs ?? [];
    const level = (lv: string) => {
      const p = progs.find((x) => x.level === lv);
      return p ? fromRules(p.rules as unknown as Rules, p.otherNotes as Record<string, string> | null, p.scholarshipText) : null;
    };
    return {
      id: u.id, name: u.name, city: u.city, website: u.website, sourceUrl: u.sourceUrl,
      checkedAt: u.checkedAt?.toISOString().slice(0, 10) ?? null,
      ug: level("UG"), pg: level("PG"),
    };
  });
  return NextResponse.json({ universities });
}

export async function POST(request: NextRequest) {
  const session = await admin(request);
  if (!session) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = webUniversitySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Check the fields", details: parsed.error.flatten() }, { status: 400 });
  try {
    const id = await saveWebUniversity(parsed.data, session.userId);
    return NextResponse.json({ id });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Could not save" }, { status: 400 });
  }
}
