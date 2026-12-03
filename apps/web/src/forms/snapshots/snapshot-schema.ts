import { z } from "zod";

export const snapshotNameSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, { message: "Name is required" })
    .max(100, { message: "Name is too long" }),
});

export type SnapshotNameValues = z.infer<typeof snapshotNameSchema>;
