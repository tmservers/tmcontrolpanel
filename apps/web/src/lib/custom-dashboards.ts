import { z } from "zod";

export const DASHBOARD_GRID_COLUMNS = 12;
export const DASHBOARD_ROW_HEIGHT = 40;
// Guards the JSON payload size only; not a product limit on widgets
export const MAX_DASHBOARD_WIDGETS = 500;

export const DASHBOARD_WIDGET_TYPES = [
  "map-carousel",
  "players",
  "rankings",
  "scores",
  "map-info",
  "chat",
  "player-list",
  "jukebox",
  "chat-log",
  "watchdog",
  "access-lists",
  "match-settings",
  "team-scores",
  "recent-matches",
  "server-status",
] as const;

export type DashboardWidgetType = (typeof DASHBOARD_WIDGET_TYPES)[number];

const resourceId = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);

export const dashboardWidgetSchema = z.object({
  id: resourceId,
  type: z.enum(DASHBOARD_WIDGET_TYPES),
  serverId: resourceId,
  x: z
    .number()
    .int()
    .min(0)
    .max(DASHBOARD_GRID_COLUMNS - 1),
  y: z.number().int().min(0).max(10_000),
  w: z.number().int().min(1).max(DASHBOARD_GRID_COLUMNS),
  h: z.number().int().min(1).max(100),
});

export type DashboardWidget = z.infer<typeof dashboardWidgetSchema>;

export const dashboardLayoutSchema = z.object({
  version: z.literal(1),
  widgets: z.array(dashboardWidgetSchema).max(MAX_DASHBOARD_WIDGETS),
});

export type DashboardLayout = z.infer<typeof dashboardLayoutSchema>;

export const dashboardNameSchema = z.string().trim().min(1).max(100);
export const dashboardIdSchema = z.string().uuid();

export const emptyDashboardLayout = (): DashboardLayout => ({
  version: 1,
  widgets: [],
});

// Stored layouts are re-read leniently: unknown or broken widgets are dropped, not fatal
export function readDashboardLayout(raw: unknown): DashboardLayout {
  if (!raw || typeof raw !== "object") return emptyDashboardLayout();
  const widgets = (raw as { widgets?: unknown }).widgets;
  if (!Array.isArray(widgets)) return emptyDashboardLayout();
  return {
    version: 1,
    widgets: widgets.flatMap((w) => {
      const parsed = dashboardWidgetSchema.safeParse(w);
      return parsed.success ? [parsed.data] : [];
    }),
  };
}

export const dashboardShareSchema = z.object({
  type: z.enum(["user", "group"]),
  targetId: z.string().uuid(),
  canEdit: z.boolean(),
});

export type DashboardShareInput = z.infer<typeof dashboardShareSchema>;
