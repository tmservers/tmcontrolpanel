import { z } from "zod";

// Built-in game UI modules (Common.UIModules.*), script API >= 3.2.0

export const UI_MODULES_MIN_API_VERSION = "3.2.0";

// Manialink space: x in [-160, 160], y in [-90, 90]
export const UI_MODULE_POSITION_LIMIT = { x: 160, y: 90 } as const;
export const UI_MODULE_SCALE_LIMIT = { min: 0, max: 10 } as const;

export interface UiModule {
  id: string;
  position: [number, number];
  scale: number;
  visible: boolean;
}

export const uiModuleIdSchema = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[A-Za-z0-9_.:-]+$/);

// A saved override; absent properties keep the mode default
export const uiModuleOverrideSchema = z.object({
  id: uiModuleIdSchema,
  position: z
    .tuple([
      z
        .number()
        .finite()
        .min(-UI_MODULE_POSITION_LIMIT.x)
        .max(UI_MODULE_POSITION_LIMIT.x),
      z
        .number()
        .finite()
        .min(-UI_MODULE_POSITION_LIMIT.y)
        .max(UI_MODULE_POSITION_LIMIT.y),
    ])
    .optional(),
  scale: z
    .number()
    .finite()
    .min(UI_MODULE_SCALE_LIMIT.min)
    .max(UI_MODULE_SCALE_LIMIT.max)
    .optional(),
  visible: z.boolean().optional(),
});
export type UiModuleOverride = z.infer<typeof uiModuleOverrideSchema>;

export const uiModuleOverridesSchema = z.array(uiModuleOverrideSchema).max(200);

export interface UiModulesState {
  // False when the mode's script API is older than 3.2.0 or the mode doesn't answer
  supported: boolean;
  apiVersion: string | null;
  // Current mode script name; layouts are stored per script
  script: string;
  modules: UiModule[];
}

// Body of Common.UIModules.SetProperties; only the given properties are flagged for update
export function toSetPropertiesPayload(overrides: UiModuleOverride[]): string {
  return JSON.stringify({
    uimodules: overrides.map((o) => ({
      id: o.id,
      ...(o.position && { position: o.position, position_update: true }),
      ...(o.scale !== undefined && { scale: o.scale, scale_update: true }),
      ...(o.visible !== undefined && {
        visible: o.visible,
        visible_update: true,
      }),
    })),
  });
}

export function toResetPropertiesPayload(ids: string[]): string {
  return JSON.stringify({ uimodules: ids });
}

// Replaces overrides by id; later entries win
export function mergeUiModuleOverrides(
  current: UiModuleOverride[],
  changes: UiModuleOverride[],
): UiModuleOverride[] {
  const byId = new Map(current.map((o) => [o.id, o]));
  for (const change of changes) byId.set(change.id, change);
  return [...byId.values()];
}

// Semver core comparison; pre-release and build parts are ignored
export function isApiVersionAtLeast(version: string, minimum: string): boolean {
  const parse = (v: string) =>
    v
      .split(/[-+]/)[0]
      .split(".")
      .map((part) => Number.parseInt(part, 10) || 0);
  const a = parse(version);
  const b = parse(minimum);
  for (let i = 0; i < 3; i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    if (diff !== 0) return diff > 0;
  }
  return true;
}

// Callback payload is untrusted; drops malformed entries
export function parseUiModules(raw: unknown): UiModule[] {
  if (!Array.isArray(raw)) return [];
  const modules: UiModule[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const { id, position, scale, visible } = entry as Record<string, unknown>;
    if (typeof id !== "string" || id.length === 0) continue;
    const pos =
      Array.isArray(position) &&
      typeof position[0] === "number" &&
      typeof position[1] === "number"
        ? ([position[0], position[1]] as [number, number])
        : ([0, 0] as [number, number]);
    modules.push({
      id,
      position: pos,
      scale: typeof scale === "number" ? scale : 1,
      visible: typeof visible === "boolean" ? visible : true,
    });
  }
  return modules;
}

export const uiModulesApplyBodySchema = z.object({
  script: z.string().min(1).max(255),
  modules: uiModuleOverridesSchema,
});
export type UiModulesApplyBody = z.infer<typeof uiModulesApplyBodySchema>;

export const uiModulesResetBodySchema = z.object({
  script: z.string().min(1).max(255),
  // Empty resets every module the mode has loaded
  ids: z.array(uiModuleIdSchema).max(200),
});
export type UiModulesResetBody = z.infer<typeof uiModulesResetBodySchema>;

export interface UiModulesApplyResult {
  // False when the server runs a different script now; the layout is applied when it returns
  applied: boolean;
}
