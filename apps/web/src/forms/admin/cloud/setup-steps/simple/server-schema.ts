import { AddHetznerServerSchema } from "@/forms/admin/hetzner/server/add-hetzner-server-schema";
import z from "zod";

export const ServerSchema = AddHetznerServerSchema.omit({
  superAdminPassword: true,
  adminPassword: true,
  userPassword: true,
  filemanagerPassword: true,
}).extend({
  controller: z.boolean().optional(),
});
