import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { z } from "zod";
import { SessionData, sessionOptions } from "@/lib/session";
import { prisma } from "@/lib/db";
import { canEditLead } from "@/lib/permissions";
import { CALL_OUTCOMES } from "@/lib/callOutcomes";

const schema = z.object({
  outcome: z.enum(CALL_OUTCOMES.map((o) => o.key) as [string, ...string[]]),
  note: z.string().max(2000).optional(),
  nextFollowUpAt: z.string().optional(),
});

/**
 * Logs a call attempt in one tap:
 *  - every attempt is recorded in the activity timeline
 *  - an answered call sets lastContactedAt and moves NEW → CONTACTED
 *  - an optional next follow-up is scheduled at the same time
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getIronSession<SessionData>(request, NextResponse.next(), sessionOptions);
  if (!session.userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const existing = await prisma.lead.findFirst({ where: { OR: [{ id }, { leadId: id }] } });
  if (!existing) return NextResponse.json({ error: "Lead not found" }, { status: 404 });
  if (!canEditLead(session, existing)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Invalid input", details: parsed.error.flatten() }, { status: 400 });
  const { outcome, note, nextFollowUpAt } = parsed.data;

  const answered = outcome === "ANSWERED";
  const data: Record<string, unknown> = {};
  if (answered) data.lastContactedAt = new Date();
  if (answered && existing.status === "NEW") data.status = "CONTACTED";
  if (nextFollowUpAt) {
    data.nextFollowUpAt = new Date(nextFollowUpAt);
    if (note) data.followUpNotes = note;
  }

  const [lead] = await prisma.$transaction([
    prisma.lead.update({ where: { id: existing.id }, data }),
    prisma.leadActivity.create({
      data: {
        leadId: existing.id,
        userId: session.userId,
        action: "LOG_CALL",
        metadata: { outcome, note: note || null, nextFollowUpAt: nextFollowUpAt || null },
      },
    }),
    ...(data.status
      ? [prisma.leadActivity.create({
          data: { leadId: existing.id, userId: session.userId, action: "CHANGE_STATUS", metadata: { from: existing.status, to: data.status as string } },
        })]
      : []),
  ]);

  return NextResponse.json({ lead });
}
