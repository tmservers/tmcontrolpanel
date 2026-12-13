import { BUILTIN_COMMANDS } from "@tmcontrolpanel/shared";
import { z } from "zod";

export const ServerSettingsSchema = z.object({
  defaultOptions: z.object({
    Name: z.string().min(1, "Server name is required"),
    Comment: z.string().optional(),
    Password: z.string().optional(),
    PasswordForSpectator: z.string().optional(),
    NextCallVoteTimeOut: z.coerce
      .number()
      .int()
      .min(0, "Vote Timeout must be atleast 0")
      .max(255, "Vote Timeout must be less than or equal 255"),
    CallVoteRatio: z.coerce
      .number()
      .min(-1, "Vote Ratio must be atleast -1")
      .max(100, "Vote Ratio must be less than or equal 100"),
    HideServer: z.coerce
      .number()
      .int()
      .min(0, "Server Visibility is required")
      .max(2, "Server Visibility is required"),
    NextMaxPlayers: z.coerce
      .number()
      .int()
      .min(0, "Max Players must be atleast 0")
      .max(255, "Max Players must be less than or equal to 255")
      .optional(),
    NextMaxSpectators: z.coerce
      .number()
      .int()
      .min(0, "Max Spectators must be atleast 0")
      .max(255, "Max Spectators must be less than or equal to 255")
      .optional(),
    KeepPlayerSlots: z.boolean(),
    AutoSaveReplays: z.boolean(),
    DisableHorns: z.boolean(),
    DisableServiceAnnounces: z.boolean(),
  }),

  allowMapDownload: z.boolean(),
  downloadRate: z.coerce.number().int().min(1, "Download Rate is required"),
  uploadRate: z.coerce.number().int().min(1, "Upload Rate is required"),
  profileSkins: z.boolean(),

  enableHelpCommand: z.boolean().optional(),
  // On: the linked server controller decides and disabledCommands is only shown
  autoDisableCommands: z.boolean().optional(),
  disabledCommands: z.array(z.enum(BUILTIN_COMMANDS)).optional(),
  recordEvents: z.boolean().optional(),
  chatLogEnabled: z.boolean().optional(),
  chatLogRetentionDays: z.coerce
    .number()
    .int()
    .min(1, "Keep chat for at least 1 day")
    .max(365, "Keep chat for at most 365 days")
    .optional(),
});

export type ServerSettingsSchemaType = z.infer<typeof ServerSettingsSchema>;
