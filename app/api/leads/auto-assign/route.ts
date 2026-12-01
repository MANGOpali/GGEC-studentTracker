import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { SessionData, sessionOptions } from "@/lib/session";
import { assignAllUnassigned } from "@/services/autoAssignService";

// Admin: distribute every open, unassigned study-abroad lead to the least-loaded counsellors.
export async function POST(request: NextRequest) {
  const session = await getIronSession<SessionData>(request, NextResponse.next(), sessionOptions);
  if (!session.userId || session.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const result = await assignAllUnassigned(session.userId);
  return NextResponse.json(result);
}
