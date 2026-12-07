import { AddHetznerServerSchema } from "@/forms/admin/hetzner/server/add-hetzner-server-schema";
import z from "zod";

export const ServerSchema = AddHetznerServerSchema.extend({
  controller: z.boolean().optional(),
});
