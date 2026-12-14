import { z } from "zod";

export const GUIDE_CATEGORIES = [
  {
    id: "getting-started",
    title: "Getting started",
    description:
      "Set up a Trackmania dedicated server, pick where to host it and get your first server online.",
  },
  {
    id: "managing",
    title: "Managing servers",
    description:
      "Maps, game modes, players, schedules and everything else you do on a running server.",
  },
  {
    id: "plugins",
    title: "Plugins and controllers",
    description:
      "Extend your server with plugins from the marketplace or a server controller.",
  },
  {
    id: "events",
    title: "Events and tournaments",
    description:
      "Run cups, leagues and match days on servers that only cost money when they run.",
  },
  {
    id: "integrations",
    title: "Integrations",
    description: "Connect TMControlPanel to Discord, scripts and other tools.",
  },
  {
    id: "self-hosting",
    title: "Self-hosting",
    description:
      "Run TMControlPanel on your own machines: install, back up, scale and upgrade.",
  },
] as const;

export type GuideCategoryId = (typeof GUIDE_CATEGORIES)[number]["id"];
export type GuideCategory = (typeof GUIDE_CATEGORIES)[number];

const categoryIds = GUIDE_CATEGORIES.map((c) => c.id) as [
  GuideCategoryId,
  ...GuideCategoryId[],
];

export const guideFrontmatterSchema = z.object({
  title: z.string().min(1),
  description: z.string().min(50).max(200),
  category: z.enum(categoryIds),
  order: z.number().int(),
  updated: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  keywords: z.array(z.string()).optional(),
  related: z.array(z.string()).optional(),
  experimental: z.boolean().optional(),
});

export type GuideFrontmatter = z.infer<typeof guideFrontmatterSchema>;

export type GuideHeading = { depth: 2 | 3; text: string; id: string };

export type GuideMeta = GuideFrontmatter & { slug: string; href: string };

export type Guide = GuideMeta & { body: string; headings: GuideHeading[] };

export function getCategory(id: string): GuideCategory | undefined {
  return GUIDE_CATEGORIES.find((c) => c.id === id);
}

export function guideHref(category: string, slug: string): string {
  return `/guides/${category}/${slug}`;
}

// Same ids on the rendered headings and in the table of contents
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[`*_~[\]()]/g, "")
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

function parseValue(raw: string): unknown {
  const value = raw.trim();
  if (value === "true") return true;
  if (value === "false") return false;
  if (/^-?\d+$/.test(value)) return Number(value);
  if (value.startsWith("[") && value.endsWith("]")) {
    const inner = value.slice(1, -1).trim();
    return inner
      .split(",")
      .map((v) => unquote(v.trim()))
      .filter(Boolean);
  }
  return unquote(value);
}

function unquote(value: string): string {
  const quoted = /^(["'])(.*)\1$/.exec(value);
  return quoted ? quoted[2] : value;
}

// Flat YAML subset: `key: value`, inline `[a, b]` lists, booleans, integers, # comments
export function parseGuideSource(source: string): {
  data: Record<string, unknown>;
  body: string;
} {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(source);
  if (!match) throw new Error("Missing frontmatter");

  // Indented lines continue the previous key; `- item` lines build a list
  const raw: [key: string, value: string, items: string[]][] = [];
  for (const line of match[1].split(/\r?\n/)) {
    const trimmed = line.replace(/\s+#\s.*$/, "").trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const last = raw.at(-1);
    if (/^\s/.test(line) || trimmed.startsWith("- ")) {
      if (!last) throw new Error(`Invalid frontmatter line: ${line}`);
      if (trimmed.startsWith("- "))
        last[2].push(unquote(trimmed.slice(2).trim()));
      else last[1] = `${last[1]} ${trimmed}`.trim();
      continue;
    }
    const idx = trimmed.indexOf(":");
    if (idx === -1) throw new Error(`Invalid frontmatter line: ${line}`);
    raw.push([trimmed.slice(0, idx).trim(), trimmed.slice(idx + 1).trim(), []]);
  }

  const data: Record<string, unknown> = {};
  for (const [key, value, items] of raw) {
    data[key] = items.length && !value ? items : parseValue(value);
  }
  return { data, body: source.slice(match[0].length) };
}

export function extractHeadings(body: string): GuideHeading[] {
  const headings: GuideHeading[] = [];
  let inFence = false;
  for (const line of body.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
    if (inFence) continue;
    const m = /^(#{2,3})\s+(.+?)\s*#*\s*$/.exec(line);
    if (!m) continue;
    const text = m[2].replace(/[`*_]/g, "");
    headings.push({ depth: m[1].length as 2 | 3, text, id: slugify(text) });
  }
  return headings;
}

export function groupByCategory<T extends { category: string }>(
  guides: T[],
): { category: GuideCategory; guides: T[] }[] {
  return GUIDE_CATEGORIES.map((category) => ({
    category,
    guides: guides.filter((g) => g.category === category.id),
  })).filter((group) => group.guides.length > 0);
}
