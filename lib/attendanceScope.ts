import { Prisma } from "@prisma/client";
import type { SessionData } from "@/lib/session";

/**
 * Who belongs on a class attendance sheet (SQL condition on alias `l` = "Lead"):
 * IELTS/PTE students with a teacher, not completed/dropped. Teachers only see their own.
 */
export function eligibleStudentsSql(session: SessionData) {
  return Prisma.sql`l."isArchived" = false AND l."teacherId" IS NOT NULL
    AND l."leadType"::text IN ('IELTS_CLASS', 'PTE_CLASS')
    AND (l."studentStatus" IS NULL OR l."studentStatus"::text NOT IN ('COMPLETE', 'DROPPED'))
    ${session.role === "TEACHER" ? Prisma.sql`AND l."teacherId" = ${session.userId}` : Prisma.empty}`;
}
