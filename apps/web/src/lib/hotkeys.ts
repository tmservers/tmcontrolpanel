import { z } from "zod";

// Hotkey definitions, binding parsing and matching. Safe for browser and server.

export type HotkeyCategory = "general" | "navigation" | "server" | "dashboard";

export const HOTKEY_ACTIONS = [
  // General
  {
    id: "palette.servers",
    category: "general",
    label: "Open server switcher",
    defaultBinding: "ctrl+space",
  },
  {
    id: "palette.commands",
    category: "general",
    label: "Open command palette",
    defaultBinding: "mod+k",
  },
  {
    id: "help",
    category: "general",
    label: "Show keyboard shortcuts",
    defaultBinding: "?",
  },
  {
    id: "page.search",
    category: "general",
    label: "Focus the page search",
    defaultBinding: "/",
  },
  {
    id: "sidebar.toggle",
    category: "general",
    label: "Toggle sidebar",
    defaultBinding: "mod+b",
  },
  // Panel pages
  {
    id: "nav.dashboard",
    category: "navigation",
    label: "Go to dashboard",
    defaultBinding: "g d",
  },
  {
    id: "nav.dashboards",
    category: "navigation",
    label: "Go to custom dashboards",
    defaultBinding: "g b",
  },
  {
    id: "nav.players",
    category: "navigation",
    label: "Go to player search",
    defaultBinding: "g u",
  },
  {
    id: "nav.plugins",
    category: "navigation",
    label: "Go to plugin marketplace",
    defaultBinding: "g k",
  },
  {
    id: "nav.settings",
    category: "navigation",
    label: "Go to account settings",
    defaultBinding: "g ,",
  },
  // Pages of the current server
  {
    id: "server.game",
    category: "server",
    label: "Go to Game",
    defaultBinding: "g g",
  },
  {
    id: "server.live",
    category: "server",
    label: "Go to Live",
    defaultBinding: "g l",
  },
  {
    id: "server.players",
    category: "server",
    label: "Go to Players",
    defaultBinding: "g p",
  },
  {
    id: "server.maps",
    category: "server",
    label: "Go to Maps",
    defaultBinding: "g m",
  },
  {
    id: "server.tmx",
    category: "server",
    label: "Go to TMX",
    defaultBinding: "g t",
  },
  {
    id: "server.records",
    category: "server",
    label: "Go to Records",
    defaultBinding: "g r",
  },
  {
    id: "server.settings",
    category: "server",
    label: "Go to server Settings",
    defaultBinding: "g s",
  },
  {
    id: "server.plugins",
    category: "server",
    label: "Go to server Plugins",
    defaultBinding: "g x",
  },
  {
    id: "server.files",
    category: "server",
    label: "Go to Files",
    defaultBinding: "g f",
  },
  {
    id: "server.snapshots",
    category: "server",
    label: "Go to Snapshots",
    defaultBinding: "g n",
  },
  {
    id: "server.prev",
    category: "server",
    label: "Previous server",
    defaultBinding: "[",
  },
  {
    id: "server.next",
    category: "server",
    label: "Next server",
    defaultBinding: "]",
  },
  {
    id: "server.nextMap",
    category: "server",
    label: "Skip to the next map",
    defaultBinding: "shift+n",
  },
  {
    id: "server.restartMap",
    category: "server",
    label: "Restart the current map",
    defaultBinding: "shift+r",
  },
  {
    id: "server.pause",
    category: "server",
    label: "Pause or resume the match",
    defaultBinding: "shift+p",
  },
  {
    id: "server.unpause",
    category: "server",
    label: "Resume the match",
    defaultBinding: "shift+u",
  },
  // Only on a custom dashboard page; the page registers the handlers
  {
    id: "dashboard.prev",
    category: "dashboard",
    label: "Previous dashboard",
    defaultBinding: "{",
  },
  {
    id: "dashboard.next",
    category: "dashboard",
    label: "Next dashboard",
    defaultBinding: "}",
  },
  {
    id: "dashboard.expand",
    category: "dashboard",
    label: "Expand or collapse the dashboard",
    defaultBinding: "e",
  },
  {
    id: "dashboard.fullscreen",
    category: "dashboard",
    label: "Toggle dashboard fullscreen",
    defaultBinding: "f",
  },
  {
    id: "dashboard.edit",
    category: "dashboard",
    label: "Edit the dashboard layout",
    defaultBinding: "shift+e",
  },
  {
    id: "dashboard.addWidget",
    category: "dashboard",
    label: "Add a widget",
    defaultBinding: "a",
  },
  {
    id: "dashboard.save",
    category: "dashboard",
    label: "Save the dashboard layout",
    defaultBinding: "mod+s",
  },
] as const satisfies readonly {
  id: string;
  category: HotkeyCategory;
  label: string;
  defaultBinding: string | null;
}[];

export type HotkeyAction = (typeof HOTKEY_ACTIONS)[number];
export type HotkeyActionId = HotkeyAction["id"];

export const HOTKEY_CATEGORY_LABELS: Record<HotkeyCategory, string> = {
  general: "General",
  navigation: "Panel pages",
  server: "Current server",
  dashboard: "Custom dashboard",
};

export const HOTKEY_ACTION_IDS = HOTKEY_ACTIONS.map((a) => a.id) as [
  HotkeyActionId,
  ...HotkeyActionId[],
];

const MODIFIERS = ["ctrl", "alt", "shift", "meta"] as const;
type Modifier = (typeof MODIFIERS)[number];

export interface KeyCombo {
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  meta: boolean;
  key: string;
}

// Steps of a binding: "g m" is two steps, "ctrl+k" is one
export type ParsedBinding = KeyCombo[];

export const MAX_BINDING_STEPS = 2;

const KEY_ALIASES: Record<string, string> = {
  " ": "space",
  spacebar: "space",
  esc: "escape",
  return: "enter",
  del: "delete",
  up: "arrowup",
  down: "arrowdown",
  left: "arrowleft",
  right: "arrowright",
  plus: "+",
};

// Keys that only exist as modifiers and can't end a combo
const MODIFIER_KEYS = new Set([
  "control",
  "alt",
  "shift",
  "meta",
  "os",
  "altgraph",
]);

export function normalizeKey(key: string): string {
  const lower = key.toLowerCase();
  return KEY_ALIASES[lower] ?? lower;
}

// Symbols typed with Shift on many layouts ("?", "!") ignore Shift when matching
function isSymbol(key: string) {
  return key.length === 1 && !/[a-z0-9]/.test(key);
}

export function isMac(): boolean {
  if (typeof navigator === "undefined") return false;
  return /mac|iphone|ipad|ipod/i.test(
    navigator.platform || navigator.userAgent,
  );
}

export function parseCombo(text: string, mac = isMac()): KeyCombo | null {
  const raw = text.trim().toLowerCase();
  if (!raw) return null;
  // A trailing "+" is the plus key itself ("ctrl++")
  const parts = raw.endsWith("++")
    ? [...raw.slice(0, -2).split("+").filter(Boolean), "+"]
    : raw.split("+");
  const combo: KeyCombo = {
    ctrl: false,
    alt: false,
    shift: false,
    meta: false,
    key: "",
  };

  for (const [i, part] of parts.entries()) {
    const last = i === parts.length - 1;
    if (!part) return null;
    if (!last) {
      let mod: Modifier | null = null;
      if (part === "mod") mod = mac ? "meta" : "ctrl";
      else if (part === "cmd" || part === "command") mod = "meta";
      else if (part === "control") mod = "ctrl";
      else if (part === "option") mod = "alt";
      else if ((MODIFIERS as readonly string[]).includes(part))
        mod = part as Modifier;
      if (!mod || combo[mod]) return null;
      combo[mod] = true;
      continue;
    }
    const key = normalizeKey(part);
    if (MODIFIER_KEYS.has(key)) return null;
    combo.key = key;
  }

  if (isSymbol(combo.key)) combo.shift = false;
  return combo.key ? combo : null;
}

export function parseBinding(
  text: string,
  mac = isMac(),
): ParsedBinding | null {
  const steps = text.trim().split(/\s+/).filter(Boolean);
  if (steps.length === 0 || steps.length > MAX_BINDING_STEPS) return null;
  const parsed = steps.map((s) => parseCombo(s, mac));
  return parsed.every((c): c is KeyCombo => c !== null) ? parsed : null;
}

export function comboToString(combo: KeyCombo): string {
  const mods = MODIFIERS.filter((m) => combo[m]);
  return [...mods, combo.key].join("+");
}

// Canonical form, so "Ctrl+K" and "ctrl+k" compare equal
export function normalizeBinding(text: string, mac = isMac()): string | null {
  const parsed = parseBinding(text, mac);
  return parsed ? parsed.map(comboToString).join(" ") : null;
}

const MAC_SYMBOLS: Record<Modifier, string> = {
  ctrl: "⌃",
  alt: "⌥",
  shift: "⇧",
  meta: "⌘",
};
const PC_LABELS: Record<Modifier, string> = {
  ctrl: "Ctrl",
  alt: "Alt",
  shift: "Shift",
  meta: "Win",
};
const KEY_LABELS: Record<string, string> = {
  space: "Space",
  escape: "Esc",
  enter: "Enter",
  backspace: "Backspace",
  delete: "Delete",
  tab: "Tab",
  arrowup: "↑",
  arrowdown: "↓",
  arrowleft: "←",
  arrowright: "→",
};

// Key caps for display: [["Ctrl", "K"]] or [["G"], ["M"]]
export function formatBinding(text: string, mac = isMac()): string[][] {
  const parsed = parseBinding(text, mac);
  if (!parsed) return [];
  return parsed.map((combo) => {
    const mods = MODIFIERS.filter((m) => combo[m]).map((m) =>
      mac ? MAC_SYMBOLS[m] : PC_LABELS[m],
    );
    const key =
      KEY_LABELS[combo.key] ??
      (/^f\d{1,2}$/.test(combo.key)
        ? combo.key.toUpperCase()
        : combo.key.toUpperCase());
    return [...mods, key];
  });
}

export function formatBindingText(text: string, mac = isMac()): string {
  return formatBinding(text, mac)
    .map((caps) => caps.join(mac ? "" : "+"))
    .join(" then ");
}

type KeyEventLike = Pick<
  KeyboardEvent,
  "key" | "code" | "ctrlKey" | "altKey" | "shiftKey" | "metaKey"
>;

// Combo for a keydown event, null for a lone modifier press
export function comboFromEvent(event: KeyEventLike): KeyCombo | null {
  let key = normalizeKey(event.key ?? "");
  if (
    !key ||
    MODIFIER_KEYS.has(key) ||
    key === "dead" ||
    key === "unidentified"
  ) {
    return null;
  }
  // Alt changes the typed character on macOS ("˜" for Alt+N); use the physical key
  if (event.altKey) {
    const m = /^(?:Key([A-Z])|Digit(\d))$/.exec(event.code ?? "");
    if (m) key = (m[1] ?? m[2]).toLowerCase();
  }
  return {
    ctrl: event.ctrlKey,
    alt: event.altKey,
    meta: event.metaKey,
    shift: isSymbol(key) ? false : event.shiftKey,
    key,
  };
}

export function combosEqual(a: KeyCombo, b: KeyCombo): boolean {
  return (
    a.key === b.key &&
    a.ctrl === b.ctrl &&
    a.alt === b.alt &&
    a.shift === b.shift &&
    a.meta === b.meta
  );
}

// Combos with Ctrl, Alt or Meta still fire while typing in a field
export function hasCommandModifier(combo: KeyCombo): boolean {
  return combo.ctrl || combo.alt || combo.meta;
}

// Stored per user: bindings override defaults, null disables a shortcut
export const hotkeyBindingSchema = z
  .string()
  .trim()
  .max(64)
  .refine((v) => parseBinding(v, false) !== null, "Invalid shortcut");

export const hotkeySettingsSchema = z.object({
  enabled: z.boolean(),
  bindings: z.partialRecord(
    z.enum(HOTKEY_ACTION_IDS),
    hotkeyBindingSchema.nullable(),
  ),
});

export type HotkeySettings = z.infer<typeof hotkeySettingsSchema>;

export const DEFAULT_HOTKEY_SETTINGS: HotkeySettings = {
  enabled: true,
  bindings: {},
};

// Parses stored JSON, dropping unknown actions or broken bindings instead of failing
export function readHotkeySettings(value: unknown): HotkeySettings {
  if (!value || typeof value !== "object") return DEFAULT_HOTKEY_SETTINGS;
  const raw = value as { enabled?: unknown; bindings?: unknown };
  const bindings: HotkeySettings["bindings"] = {};
  if (raw.bindings && typeof raw.bindings === "object") {
    for (const [id, binding] of Object.entries(raw.bindings)) {
      if (!(HOTKEY_ACTION_IDS as string[]).includes(id)) continue;
      if (binding === null) bindings[id as HotkeyActionId] = null;
      else if (typeof binding === "string" && parseBinding(binding, false)) {
        bindings[id as HotkeyActionId] = binding;
      }
    }
  }
  return { enabled: raw.enabled !== false, bindings };
}

// Effective binding per action after applying the user's overrides
export function resolveBindings(
  settings: HotkeySettings | undefined,
): Record<HotkeyActionId, string | null> {
  const result = {} as Record<HotkeyActionId, string | null>;
  for (const action of HOTKEY_ACTIONS) {
    const override = settings?.bindings[action.id];
    result[action.id] =
      override === undefined ? action.defaultBinding : override;
  }
  return result;
}

// Actions whose bindings collide, either equal or one a prefix of the other
export function findConflicts(
  bindings: Record<HotkeyActionId, string | null>,
  mac = isMac(),
): Map<HotkeyActionId, HotkeyActionId[]> {
  const parsed = Object.entries(bindings)
    .map(
      ([id, b]) =>
        [id as HotkeyActionId, b ? parseBinding(b, mac) : null] as const,
    )
    .filter((e): e is [HotkeyActionId, ParsedBinding] => e[1] !== null);
  const conflicts = new Map<HotkeyActionId, HotkeyActionId[]>();

  for (const [i, [idA, a]] of parsed.entries()) {
    for (const [idB, b] of parsed.slice(i + 1)) {
      const n = Math.min(a.length, b.length);
      if (a.slice(0, n).every((c, k) => combosEqual(c, b[k]))) {
        conflicts.set(idA, [...(conflicts.get(idA) ?? []), idB]);
        conflicts.set(idB, [...(conflicts.get(idB) ?? []), idA]);
      }
    }
  }
  return conflicts;
}

export type SequenceResult =
  | { type: "match"; id: HotkeyActionId }
  | { type: "pending" }
  | { type: "none" };

// Matches the pressed steps against the bindings; a prefix of a longer binding is pending
export function matchSequence(
  pressed: KeyCombo[],
  bindings: Record<HotkeyActionId, string | null>,
  mac = isMac(),
): SequenceResult {
  let pending = false;
  for (const [id, binding] of Object.entries(bindings)) {
    if (!binding) continue;
    const parsed = parseBinding(binding, mac);
    if (!parsed || parsed.length < pressed.length) continue;
    if (!pressed.every((c, i) => combosEqual(c, parsed[i]))) continue;
    if (parsed.length === pressed.length) {
      return { type: "match", id: id as HotkeyActionId };
    }
    pending = true;
  }
  return pending ? { type: "pending" } : { type: "none" };
}
