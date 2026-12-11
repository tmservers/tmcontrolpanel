// Per-process promise cache: concurrent and repeated reads within the TTL share one load
export function createTtlCache<V>(ttlMs: number, maxEntries: number) {
  const entries = new Map<string, { at: number; value: Promise<V> }>();

  return {
    get(key: string, load: () => Promise<V>): Promise<V> {
      const now = Date.now();
      const hit = entries.get(key);
      if (hit && now - hit.at < ttlMs) return hit.value;

      if (entries.size >= maxEntries) {
        for (const [k, entry] of entries) {
          if (now - entry.at >= ttlMs) entries.delete(k);
        }
        if (entries.size >= maxEntries) entries.clear();
      }

      const value = load();
      entries.set(key, { at: now, value });
      // Failures shouldn't stick for the whole TTL
      value.catch(() => {
        if (entries.get(key)?.value === value) entries.delete(key);
      });
      return value;
    },
    delete(key: string) {
      entries.delete(key);
    },
    clear() {
      entries.clear();
    },
  };
}
