import { z } from "zod";

export const DashboardNameSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, { message: "Name is required" })
    .max(100, { message: "Name is too long" }),
});

export type DashboardNameSchemaType = z.infer<typeof DashboardNameSchema>;
