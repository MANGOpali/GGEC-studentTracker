import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { SessionData, sessionOptions } from "@/lib/session";
import { prisma } from "@/lib/db";
import { canEditLead } from "@/lib/permissions";
import { MESSAGE_TEMPLATES } from "@/lib/messageTemplates";

/** POST { template } — records that a WhatsApp template was sent, for the activity timeline. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getIronSession<SessionData>(request, NextResponse.next(), sessionOptions);
  if (!session.userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const lead = await prisma.lead.findFirst({ where: { OR: [{ id }, { leadId: id }] } });
  if (!lead) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!canEditLead(session, lead)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { template } = await request.json();
  const t = MESSAGE_TEMPLATES.find((m) => m.key === template);
  if (!t) return NextResponse.json({ error: "Unknown template" }, { status: 400 });

  await prisma.leadActivity.create({
    data: { leadId: lead.id, userId: session.userId, action: "MESSAGE_SENT", metadata: { channel: "WHATSAPP", template: t.label } },
  });
  return NextResponse.json({ ok: true });
}
