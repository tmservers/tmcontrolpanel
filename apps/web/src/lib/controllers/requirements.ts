import type { ControllerPlugin } from "./definitions";

// Turns a plugin on or off, together with the plugins it needs or that need it. A controller
// may not start at all when a requirement is off.
export function togglePlugin(
  plugins: ControllerPlugin[],
  enabled: ReadonlySet<string>,
  id: string,
  value: boolean,
): Set<string> {
  const next = new Set(enabled);
  const visited = new Set<string>();
  const queue = [id];
  for (let current = queue.pop(); current; current = queue.pop()) {
    if (visited.has(current)) continue;
    visited.add(current);
    if (value) {
      next.add(current);
      queue.push(...(plugins.find((p) => p.id === current)?.requires ?? []));
    } else {
      next.delete(current);
      for (const plugin of plugins)
        if (plugin.requires?.includes(current)) queue.push(plugin.id);
    }
  }
  return next;
}
