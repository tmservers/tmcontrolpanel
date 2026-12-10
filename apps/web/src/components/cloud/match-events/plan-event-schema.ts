import { matchEventSchema } from "@/lib/cloud/match-events";
import { z } from "zod";

// The inputs hold local date-times; they become ISO strings on submit
export const planEventFormSchema = matchEventSchema
  .innerType()
  .extend({
    startsAt: z.string().min(1, "Start is required"),
    endsAt: z.string().min(1, "End is required"),
    groupId: z.string().optional(),
    removeJoinPassword: z.boolean(),
  })
  .superRefine((event, ctx) => {
    const start = new Date(event.startsAt).getTime();
    const end = new Date(event.endsAt).getTime();
    if (Number.isNaN(start) || Number.isNaN(end)) return;
    if (end <= start) {
      ctx.addIssue({
        code: "custom",
        path: ["endsAt"],
        message: "The end must be after the start",
      });
    } else if (end - start > 7 * 24 * 60 * 60_000) {
      ctx.addIssue({
        code: "custom",
        path: ["endsAt"],
        message: "An event lasts at most 7 days",
      });
    } else if (end <= Date.now()) {
      ctx.addIssue({
        code: "custom",
        path: ["endsAt"],
        message: "The end is in the past",
      });
    }
  });

export type PlanEventFormValues = z.infer<typeof planEventFormSchema>;
