import { Prisma } from "@prisma/client";
import { subHours } from "date-fns";
import { nepalDayBounds } from "@/lib/nepalTime";
import type { SessionData } from "@/lib/session";
import { buildLeadWhereClause } from "@/lib/permissions";
import {
  WON_STATUSES, LOST_STATUSES, FOLLOWUP_EXCLUDED_STATUSES, STALE_NEW_HOURS, isLeadStage, type LeadStage,
} from "@/lib/leadStages";

export const UNASSIGNED_WHERE: Prisma.LeadWhereInput = { assignedCounsellorId: null, leadType: "STUDY_ABROAD" };

const CLASS_LEAD_TYPES = ["IELTS_CLASS", "PTE_CLASS", "DATE_BOOKING"] as const;

/**
 * Leads whose follow-up date still counts. Study-abroad leads drop out once won or lost.
 * Class students are usually Enrolled / In class, and staff schedule follow-ups for them on
 * purpose (fees, renewals, next course), so for them only lost leads and dropped students drop out.
 */
export function followUpActiveWhere(): Prisma.LeadWhereInput {
  return {
    OR: [
      { status: { notIn: [...FOLLOWUP_EXCLUDED_STATUSES] } as Prisma.EnumLeadStatusFilter },
      {
        leadType: { in: [...CLASS_LEAD_TYPES] },
        status: { notIn: [...LOST_STATUSES] } as Prisma.EnumLeadStatusFilter,
        OR: [{ studentStatus: null }, { studentStatus: { not: "DROPPED" } }],
      },
    ],
  };
}

/** Raw-SQL twin of followUpActiveWhere() for the dashboard counts (lead table aliased as `l`). */
export function followUpActiveSql(): Prisma.Sql {
  return Prisma.sql`(l.status::text <> ALL(${[...FOLLOWUP_EXCLUDED_STATUSES]})
    OR (l."leadType"::text = ANY(${[...CLASS_LEAD_TYPES]})
        AND l.status::text <> ALL(${[...LOST_STATUSES]})
        AND l."studentStatus" IS DISTINCT FROM 'DROPPED'))`;
}

export function stageWhere(stage: LeadStage, now = new Date()): Prisma.LeadWhereInput {
  const { todayStart, todayEnd } = nepalDayBounds(now); // office day in Nepal time
  switch (stage) {
    case "new":
      return { status: "NEW" };
    case "stale":
      return { status: "NEW", createdAt: { lt: subHours(now, STALE_NEW_HOURS) } };
    case "due_today":
      return { nextFollowUpAt: { gte: todayStart, lte: todayEnd }, ...followUpActiveWhere() };
    case "overdue":
      return { nextFollowUpAt: { lt: todayStart }, ...followUpActiveWhere() };
    case "in_process":
      return { status: { notIn: ["NEW", ...WON_STATUSES, ...LOST_STATUSES] } as Prisma.EnumLeadStatusFilter };
    case "won":
      return { status: { in: [...WON_STATUSES] } as Prisma.EnumLeadStatusFilter };
    case "lost":
      return { status: { in: [...LOST_STATUSES] } as Prisma.EnumLeadStatusFilter };
  }
}

type FilterKey = "leadType" | "stage" | "unassigned";

/**
 * Builds the lead-list where clause from URL params.
 * Every condition is AND-ed so search can never widen the role restriction.
 * `omit` drops some filters — used to compute tab counts.
 */
export function buildLeadListWhere(
  session: SessionData,
  sp: URLSearchParams,
  omit: FilterKey[] = [],
): Prisma.LeadWhereInput {
  const and: Prisma.LeadWhereInput[] = [];
  const get = (k: string) => sp.get(k) || "";
  const isAdmin = session.role === "ADMIN";

  const classLeads = get("classLeads");
  const stageParam = get("stage");
  const followUpView = stageParam === "overdue" || stageParam === "due_today" || get("followUp") === "upcoming";
  // For classLeads view, reception sees all class leads (not just ones they created).
  // Reception also runs follow-ups for class students: their follow-up lists match the Students
  // page (class students with a teacher, plus leads they created), which is also what they can edit.
  and.push(
    (classLeads && session.role === "RECEPTIONIST"
      ? { isArchived: false }
      : followUpView && session.role === "RECEPTIONIST"
      ? { isArchived: false, OR: [{ createdById: session.userId }, { leadType: { in: [...CLASS_LEAD_TYPES] }, teacherId: { not: null } }] }
      : buildLeadWhereClause(session)) as Prisma.LeadWhereInput,
  );

  const search = get("search").trim();
  if (search) {
    and.push({
      OR: [
        { studentName: { contains: search, mode: "insensitive" } },
        { phone: { contains: search } },
        { email: { contains: search, mode: "insensitive" } },
        { leadId: { contains: search, mode: "insensitive" } },
      ],
    });
  }

  // status accepts a comma-separated list, e.g. "APPLICATION_STARTED,APPLICATION_SUBMITTED"
  const statuses = get("status").split(",").filter(Boolean);
  if (statuses.length === 1) and.push({ status: statuses[0] as never });
  else if (statuses.length > 1) and.push({ status: { in: statuses as never } });

  const leadType = get("leadType");
  if (leadType && !omit.includes("leadType")) and.push({ leadType: leadType as never });

  if (classLeads) {
    and.push({ leadType: { in: ["IELTS_CLASS", "PTE_CLASS", "DATE_BOOKING"] }, teacherId: { not: null } });
  }

  const countryId = get("countryId");
  if (countryId) and.push({ countryId });
  const sourceId = get("sourceId");
  if (sourceId) and.push({ sourceId });
  const counsellorId = get("counsellorId");
  if (counsellorId && isAdmin) and.push({ assignedCounsellorId: counsellorId });
  const branchId = get("branchId");
  if (branchId) and.push({ branchId });
  const intakeId = get("intakeId");
  if (intakeId) and.push({ intakeId });

  const dateFrom = get("dateFrom");
  const dateTo = get("dateTo");
  if (dateFrom || dateTo) {
    const createdAt: Prisma.DateTimeFilter = {};
    if (dateFrom) createdAt.gte = new Date(dateFrom);
    if (dateTo) createdAt.lte = new Date(dateTo + "T23:59:59");
    and.push({ createdAt });
  }

  if (get("hasFollowup") === "1") and.push({ nextFollowUpAt: { not: null } });
  // Follow-ups scheduled after today (the Follow-ups page's "Upcoming" tab)
  if (get("followUp") === "upcoming") {
    and.push({ nextFollowUpAt: { gt: nepalDayBounds().todayEnd }, ...followUpActiveWhere() });
  }

  // "Unassigned" = study-abroad leads without a counsellor (class leads are handled by teachers)
  if (get("unassigned") === "1" && isAdmin && !omit.includes("unassigned")) {
    and.push(UNASSIGNED_WHERE);
  }

  const stage = get("stage");
  if (isLeadStage(stage) && !omit.includes("stage")) and.push(stageWhere(stage));

  return { AND: and };
}

/** Follow-up stages are easier to work through oldest-first */
export function leadListOrderBy(sp: URLSearchParams): Prisma.LeadOrderByWithRelationInput {
  const stage = sp.get("stage");
  if (stage === "overdue" || stage === "due_today" || sp.get("followUp") === "upcoming") return { nextFollowUpAt: "asc" };
  return { createdAt: "desc" };
}
