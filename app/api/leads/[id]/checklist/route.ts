import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { SessionData, sessionOptions } from "@/lib/session";
import { prisma } from "@/lib/db";
import { canEditLead } from "@/lib/permissions";

/** PATCH { item: string, done: boolean } — tick/untick a document-checklist item by hand. */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getIronSession<SessionData>(request, NextResponse.next(), sessionOptions);
  if (!session.userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const lead = await prisma.lead.findFirst({ where: { OR: [{ id }, { leadId: id }] } });
  if (!lead) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!canEditLead(session, lead)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { item, done } = await request.json();
  if (typeof item !== "string" || !item.trim() || item.length > 100) {
    return NextResponse.json({ error: "item required" }, { status: 400 });
  }

  const current = (lead.checklist && typeof lead.checklist === "object" && !Array.isArray(lead.checklist)
    ? lead.checklist
    : {}) as Record<string, boolean>;
  const next = { ...current };
  if (done) next[item] = true;
  else delete next[item];

  await prisma.lead.update({ where: { id: lead.id }, data: { checklist: next } });
  return NextResponse.json({ checklist: next });
}
