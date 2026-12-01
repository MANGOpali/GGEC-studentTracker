import { z } from "zod";
import { APPLICATION_STATUS_KEYS } from "@/lib/applications";

export const applicationSchema = z.object({
  universityId: z.string().optional().or(z.literal("")),
  universityName: z.string().min(1).max(200),
  course: z.string().max(200).optional().or(z.literal("")),
  intake: z.string().max(100).optional().or(z.literal("")),
  status: z.enum(APPLICATION_STATUS_KEYS).optional(),
  appliedAt: z.string().optional().or(z.literal("")),
  decisionAt: z.string().optional().or(z.literal("")),
  notes: z.string().max(2000).optional().or(z.literal("")),
});

export const applicationInclude = {
  university: { select: { id: true, name: true, country: true } },
  createdBy: { select: { name: true } },
};
