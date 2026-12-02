import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { SessionData, sessionOptions } from "@/lib/session";
import { prisma } from "@/lib/db";
import { saveWebUniversity, webUniversitySchema } from "@/services/webUniversities";

async function admin(request: NextRequest) {
  const s = await getIronSession<SessionData>(request, NextResponse.next(), sessionOptions);
  return s.userId && s.role === "ADMIN" ? s : null;
}

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await admin(request);
  if (!session) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { id } = await params;
  const parsed = webUniversitySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Check the fields", details: parsed.error.flatten() }, { status: 400 });
  try {
    await saveWebUniversity(parsed.data, session.userId, id);
    return NextResponse.json({ id });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Could not save";
    return NextResponse.json({ error: msg }, { status: msg === "Not found" ? 404 : 400 });
  }
}

/** Hide it from assessments (kept, so saved shortlists still make sense) */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await admin(request))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { id } = await params;
  const res = await prisma.university.updateMany({ where: { id, source: "WEB" }, data: { isActive: false } });
  if (!res.count) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
