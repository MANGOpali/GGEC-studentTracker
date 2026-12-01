import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { SessionData, sessionOptions } from "@/lib/session";
import { isAutoAssignEnabled, setAutoAssignEnabled } from "@/services/autoAssignService";

async function requireAdmin(request: NextRequest) {
  const session = await getIronSession<SessionData>(request, NextResponse.next(), sessionOptions);
  return session.userId && session.role === "ADMIN" ? session : null;
}

export async function GET(request: NextRequest) {
  if (!(await requireAdmin(request))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  return NextResponse.json({ enabled: await isAutoAssignEnabled() });
}

export async function PUT(request: NextRequest) {
  if (!(await requireAdmin(request))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { enabled } = await request.json();
  await setAutoAssignEnabled(!!enabled);
  return NextResponse.json({ enabled: !!enabled });
}
