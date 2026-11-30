import { z } from "zod";

export const GroupBanSchema = z.object({
  login: z.string().trim().min(1, { message: "Login is required" }),
  reason: z
    .string()
    .trim()
    .max(255, { message: "Reason can be at most 255 characters" }),
  // A datetime-local value; empty means permanent
  expiresAt: z
    .string()
    .refine((value) => !value || new Date(value).getTime() > Date.now(), {
      message: "Expiry must be in the future",
    }),
});

export type GroupBanSchemaType = z.infer<typeof GroupBanSchema>;
