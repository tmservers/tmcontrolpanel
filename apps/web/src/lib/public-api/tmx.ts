import { getTMXTags, searchTMXMappacks, searchTMXMaps } from "@/lib/api/tmx";
import type { TMXMap, TMXMappack } from "@/types/api/tmx";
import { ServerError } from "@/types/responses";
import type {
  ApiTmxMap,
  ApiTmxMappack,
} from "@tmcontrolpanel/shared/public-api";
import "server-only";

const TMX_URL = "https://trackmania.exchange";
const CACHE_TTL_MS = 60_000;
const CACHE_MAX_ENTRIES = 200;

const cache = new Map<string, { expires: number; value: unknown }>();

// Short-lived, so a bot's autocomplete does not hit TMX once per keystroke per user
async function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && hit.expires > now) return hit.value as T;
  const value = await load();
  if (cache.size >= CACHE_MAX_ENTRIES) {
    for (const [k, entry] of cache) {
      if (entry.expires <= now) cache.delete(k);
    }
    // Still full: drop the oldest entry
    if (cache.size >= CACHE_MAX_ENTRIES) {
      cache.delete(cache.keys().next().value!);
    }
  }
  cache.set(key, { expires: now + CACHE_TTL_MS, value });
  return value;
}

export function clearTmxCache(): void {
  cache.clear();
}

// Tag names or IDs to the comma-separated IDs TMX filters by
async function resolveTagIds(tags: string): Promise<string> {
  const known = await getTMXTags();
  const ids = tags
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean)
    .map((tag) => {
      const found = known.find(
        (k) =>
          String(k.ID) === tag || k.Name.toLowerCase() === tag.toLowerCase(),
      );
      if (!found) {
        throw new ServerError(`Unknown TMX tag: ${tag}`, "ValidationError");
      }
      return found.ID;
    });
  return ids.join(",");
}

interface SearchInput {
  name?: string;
  author?: string;
  tags?: string;
  after?: number;
  limit: number;
}

async function params(input: SearchInput): Promise<Record<string, string>> {
  const result: Record<string, string> = {};
  if (input.name) result.name = input.name;
  if (input.author) result.author = input.author;
  if (input.tags) {
    const ids = await resolveTagIds(input.tags);
    if (ids) result.tag = ids;
  }
  if (input.after) result.after = String(input.after);
  return result;
}

const toMap = (m: TMXMap): ApiTmxMap => ({
  mapId: m.MapId,
  uid: m.MapUid ?? null,
  name: m.GbxMapName ?? m.Name,
  authors: m.Authors.map((a) => ({ name: a.User.Name, role: a.Role })),
  awards: m.AwardCount,
  tags: m.Tags.map((t) => ({ id: t.TagId, name: t.Name })),
  medals: m.Medals && {
    author: m.Medals.Author,
    gold: m.Medals.Gold,
    silver: m.Medals.Silver,
    bronze: m.Medals.Bronze,
  },
  url: `${TMX_URL}/mapshow/${m.MapId}`,
});

const toMappack = (p: TMXMappack): ApiTmxMappack => ({
  mappackId: p.MappackId,
  name: p.Name,
  description: p.Description,
  mapCount: p.MapCount,
  owner: p.Owner?.Name ?? null,
  tags: p.Tags.map((t) => ({ id: t.TagId, name: t.Name })),
  url: `${TMX_URL}/mappack/view/${p.MappackId}`,
});

export async function searchTmxMapsPage(input: SearchInput) {
  const queryParams = await params(input);
  const key = `maps:${JSON.stringify([queryParams, input.limit])}`;
  const res = await cached(key, () => searchTMXMaps(queryParams, input.limit));
  const data = res.Results.map(toMap);
  return {
    data,
    more: res.More,
    next: res.More && data.length > 0 ? data[data.length - 1].mapId : null,
  };
}

export async function searchTmxMappacksPage(input: SearchInput) {
  const queryParams = await params(input);
  const key = `mappacks:${JSON.stringify([queryParams, input.limit])}`;
  const res = await cached(key, () =>
    searchTMXMappacks(queryParams, input.limit),
  );
  const data = res.Results.map(toMappack);
  return {
    data,
    more: res.More,
    next: res.More && data.length > 0 ? data[data.length - 1].mappackId : null,
  };
}

export async function listTmxTags() {
  const tags = await getTMXTags();
  return tags.map((t) => ({ id: t.ID, name: t.Name }));
}
