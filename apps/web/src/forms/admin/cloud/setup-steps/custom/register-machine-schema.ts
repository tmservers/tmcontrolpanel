import { hetznerServerNameSchema } from "@/forms/admin/hetzner/server/add-hetzner-server-schema";
import z from "zod";

// IPv4 or a DNS name; Trackmania advertises an IPv4 address to players
const HOST =
  /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}|(?=.{1,253}$)(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)*[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)$/;

// How the panel reaches a machine over SSH
export const sshTargetSchema = z.object({
  host: z
    .string()
    .trim()
    .regex(HOST, { message: "Enter an IPv4 address or a host name" }),
  sshPort: z.coerce
    .number()
    .int()
    .min(1, { message: "Invalid port" })
    .max(65535, { message: "Invalid port" }),
  hostKeyFingerprint: z
    .string()
    .trim()
    .regex(/^SHA256:[A-Za-z0-9+/]{43}$/, {
      message: "Use the SHA256:... form from ssh-keygen -lf",
    })
    .optional()
    .or(z.literal("")),
});

export const RegisterMachineSchema = sshTargetSchema.extend({
  name: hetznerServerNameSchema.max(128, {
    message: "Server name must be at most 128 characters",
  }),
  // Used once to install the panel's key, never stored
  rootPassword: z.string().max(256).optional(),
});

export type RegisterMachineSchemaType = z.input<typeof RegisterMachineSchema>;
