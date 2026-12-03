import {
  WEBHOOK_TYPES,
  webhookEventsSchema,
  webhookUrlProblem,
} from "@tmcontrolpanel/shared";
import { z } from "zod";

const baseSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, { message: "Name is required" })
    .max(100, { message: "Name is too long" }),
  type: z.enum(WEBHOOK_TYPES),
  url: z.string().trim().max(2048, { message: "URL is too long" }),
  events: webhookEventsSchema,
  enabled: z.boolean(),
});

export type WebhookSchemaType = z.infer<typeof baseSchema>;

// An empty URL is only valid when editing, where it keeps the stored one
export const webhookSchema = (editing: boolean) =>
  baseSchema.superRefine(({ url, type }, ctx) => {
    if (editing && !url) return;
    const problem = url ? webhookUrlProblem(url, type) : "URL is required";
    if (problem) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["url"],
        message: problem,
      });
    }
  });
