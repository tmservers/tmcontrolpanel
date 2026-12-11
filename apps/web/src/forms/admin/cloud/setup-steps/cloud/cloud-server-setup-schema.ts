import { hetznerServerNameSchema } from "@/forms/admin/hetzner/server/add-hetzner-server-schema";
import z from "zod";
import { ServerControllerSchema } from "../simple/server-controller-schema";

// One machine with one Trackmania server (stack 0); a controller gets a local database
export const CloudServerSetupSchema = z.object({
  name: hetznerServerNameSchema,
  serverType: z.string().min(1, { message: "Plan is required" }),
  location: z.string().min(1, { message: "Location is required" }),
  // Hetzner only: project SSH keys that also get root access
  sshKeyIds: z
    .array(z.string().regex(/^\d{1,20}$/))
    .max(20)
    .optional(),
  dediLogin: z.string().min(1, { message: "Dedi login is required" }),
  dediPassword: z.string().min(1, { message: "Dedi password is required" }),
  roomPassword: z.string().optional(),
  serverController: ServerControllerSchema.optional(),
  createServer: z.boolean(),
  updateServer: z.boolean(),
  groupId: z.string(),
  newGroup: z.boolean().optional(),
  serverId: z.string(),
});

export type CloudServerSetupSchemaType = z.infer<typeof CloudServerSetupSchema>;
