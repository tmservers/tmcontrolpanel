import { z } from "zod";

// notify: webhooks only; restart: the Trackmania container (restart.sh); powercycle: provider reset or reboot
export const WATCHDOG_ACTIONS = ["notify", "restart", "powercycle"] as const;
export type WatchdogAction = (typeof WATCHDOG_ACTIONS)[number];

export const WATCHDOG_ACTION_LABELS: Record<WatchdogAction, string> = {
  notify: "Notify only",
  restart: "Restart the server container",
  powercycle: "Reboot or reset the machine",
};

// Why a server counts as unhealthy
export const WATCHDOG_REASONS = [
  "ping",
  "offline",
  "callbackSilence",
  "playerStall",
] as const;
export type WatchdogReason = (typeof WATCHDOG_REASONS)[number];

export const WATCHDOG_REASON_LABELS: Record<WatchdogReason, string> = {
  ping: "The server stopped answering GBX calls",
  offline: "The server has been unreachable",
  callbackSilence: "The server sent no callbacks",
  playerStall: "Players are online but the game mode stopped answering",
};

const seconds = (min: number, max: number) =>
  z.coerce.number().int().min(min).max(max);
// 0 turns the check off; text input such as "0" counts too
const optionalSeconds = (min: number, max: number) =>
  z.coerce
    .number()
    .int()
    .refine((value) => value === 0 || (value >= min && value <= max), {
      message: `Use 0 to turn this off, or ${min} to ${max}`,
    });

// Thresholds of 0 turn that check off
export const watchdogSettingsSchema = z
  .object({
    enabled: z.boolean(),
    action: z.enum(WATCHDOG_ACTIONS),
    pingTimeoutSec: seconds(2, 60),
    pingFailures: seconds(1, 20),
    offlineSec: optionalSeconds(60, 86_400),
    callbackSilenceSec: optionalSeconds(60, 86_400),
    playerStallSec: optionalSeconds(60, 86_400),
    maxAttempts: seconds(1, 10),
    backoffSec: seconds(30, 3600),
    hetznerProjectId: z.string().min(1).max(64).nullable(),
    // Target machine: hetznerServerId for Hetzner projects, cloudServerId for the others
    hetznerServerId: z.coerce.number().int().positive().nullable(),
    cloudServerId: z.string().trim().min(1).max(128).nullable(),
    tmServerNumber: z.coerce.number().int().min(0).max(64).nullable(),
  })
  .superRefine((value, ctx) => {
    if (value.action === "notify") return;
    if (!value.hetznerProjectId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["hetznerProjectId"],
        message: "Select the cloud project of the machine",
      });
    }
    if (!value.hetznerServerId && !value.cloudServerId) {
      // The form shows one of the two fields, depending on the provider
      for (const path of ["hetznerServerId", "cloudServerId"]) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [path],
          message: "Enter the machine this server runs on",
        });
      }
    }
    if (value.action === "restart" && value.tmServerNumber === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["tmServerNumber"],
        message: "Enter the Trackmania server number on the machine",
      });
    }
  });

export type WatchdogSettings = z.infer<typeof watchdogSettingsSchema>;

export const DEFAULT_WATCHDOG_SETTINGS: WatchdogSettings = {
  enabled: false,
  action: "notify",
  pingTimeoutSec: 10,
  pingFailures: 3,
  offlineSec: 180,
  callbackSilenceSec: 0,
  playerStallSec: 900,
  maxAttempts: 3,
  backoffSec: 120,
  hetznerProjectId: null,
  hetznerServerId: null,
  cloudServerId: null,
  tmServerNumber: null,
};

// Delay before recovery attempt n (1-based): backoff doubles per attempt, capped at an hour
export function watchdogBackoffMs(backoffSec: number, attempt: number): number {
  const factor = 2 ** Math.max(0, attempt - 1);
  return Math.min(backoffSec * factor, 3600) * 1000;
}

// Body of POST /api/internal/watchdog, sent by the GBX service; the panel checks it against the stored settings
export const watchdogRecoveryRequestSchema = z.object({
  serverId: z.string().min(1).max(64),
  action: z.enum(["restart", "powercycle"]),
  reason: z.enum(WATCHDOG_REASONS),
  attempt: z.number().int().min(1).max(10),
});
export type WatchdogRecoveryRequest = z.infer<
  typeof watchdogRecoveryRequestSchema
>;

export interface WatchdogRecoveryResponse {
  ok: boolean;
  error?: string;
}
