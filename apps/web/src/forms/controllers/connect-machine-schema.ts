import { sshTargetSchema } from "@/forms/admin/cloud/setup-steps/custom/register-machine-schema";
import z from "zod";

export const ConnectMachineSchema = sshTargetSchema.extend({
  username: z
    .string()
    .trim()
    .regex(/^[A-Za-z_][A-Za-z0-9_.-]{0,63}$/, {
      message: "Enter a valid user name",
    }),
  // Used once to install the panel's key, never stored
  password: z.string().max(256).optional(),
});

export type ConnectMachineSchemaType = z.input<typeof ConnectMachineSchema>;
