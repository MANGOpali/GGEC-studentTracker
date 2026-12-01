import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { SessionData, sessionOptions } from "@/lib/session";
import { prisma } from "@/lib/db";
import { buildLeadListWhere, leadListOrderBy } from "@/lib/leadQuery";
import { format } from "date-fns";

async function getSession(req: NextRequest) {
  const res = NextResponse.next();
  return getIronSession<SessionData>(req, res, sessionOptions);
}

export async function GET(request: NextRequest) {
  const session = await getSession(request);
  if (!session.userId || session.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const where = buildLeadListWhere(session, searchParams);

  const leads = await prisma.lead.findMany({
    where,
    include: {
      country: true, source: true, intake: true, branch: true,
      assignedCounsellor: { select: { name: true } },
      createdBy: { select: { name: true } },
    },
    orderBy: leadListOrderBy(searchParams),
  });

  const headers = ["Lead ID", "Name", "Phone", "Email", "Education Level", "Country", "Course", "Intake", "Source", "Status", "Counsellor", "Branch", "Created By", "Created At", "Next Follow-up", "Notes"];

  const rows = leads.map((l) => [
    l.leadId, l.studentName, l.phone, l.email || "",
    l.educationLevel, l.country?.name || "", l.course || "",
    l.intake?.name || "", l.source.name, l.status,
    l.assignedCounsellor?.name || "", l.branch?.name || "",
    l.createdBy.name, format(l.createdAt, "dd MMM yyyy HH:mm"),
    l.nextFollowUpAt ? format(l.nextFollowUpAt, "dd MMM yyyy") : "",
    (l.notes || "").replace(/\n/g, " "),
  ].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","));

  const csv = [headers.join(","), ...rows].join("\n");

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv",
      "Content-Disposition": `attachment; filename="leads-${format(new Date(), "yyyy-MM-dd")}.csv"`,
    },
  });
}
