import {
  getServerGroup,
  ServerNavItem,
} from "@/components/shell/navbar/nav-groups";
import { ServerInfo } from "@tmcontrolpanel/shared";
import { Session } from "next-auth";

export interface ServerPage extends ServerNavItem {
  disabled: boolean;
}

export interface ServerListGroup {
  id: string;
  name: string;
  servers: ServerInfo[];
}

// Pages of a server the user may open; offline-only pages are disabled
export function getServerPages(
  server: ServerInfo,
  session: Session | null,
): ServerPage[] {
  return getServerGroup(server, session, server.id)
    .items.filter((i) => i.auth || i.auth === undefined)
    .map((i) => ({
      ...i,
      disabled: !server.isConnected && !!i.needsConnection,
    }));
}

// Same page on another server when allowed, otherwise its first available page
export function getServerTarget(
  server: ServerInfo,
  session: Session | null,
  pathname: string,
): string | null {
  const pages = getServerPages(server, session).filter((p) => !p.disabled);
  const page = pathname.match(/^\/server\/[^/]+\/([^/]+)/)?.[1];
  const match = page && pages.find((p) => p.url.split("/")[3] === page);
  return match ? match.url : (pages[0]?.url ?? null);
}

// Servers grouped like the sidebar, plus servers the user reaches outside a group
export function getServerListGroups(
  servers: ServerInfo[],
  session: Session | null,
): ServerListGroup[] {
  const groups = [...(session?.user.groups ?? [])].sort(
    (a, b) => a.order - b.order,
  );
  const seen = new Set<string>();

  const result: ServerListGroup[] = groups.map((group) => {
    const order = group.serversOrder ?? [];
    const rank = (id: string) => {
      const i = order.indexOf(id);
      return i === -1 ? Number.MAX_SAFE_INTEGER : i;
    };
    const list = servers
      .filter((s) => group.servers.some((g) => g.id === s.id))
      .sort((a, b) => rank(a.id) - rank(b.id) || a.name.localeCompare(b.name));
    list.forEach((s) => seen.add(s.id));
    return { id: group.id, name: group.name, servers: list };
  });

  const rest = servers
    .filter((s) => !seen.has(s.id))
    .sort((a, b) => a.name.localeCompare(b.name));
  if (rest.length > 0) {
    result.push({
      id: "other",
      name: result.length > 0 ? "Other servers" : "Servers",
      servers: rest,
    });
  }
  return result.filter((g) => g.servers.length > 0);
}

// Flat order used by the previous/next server shortcuts, without duplicates
export function getServerOrder(
  servers: ServerInfo[],
  session: Session | null,
): ServerInfo[] {
  const seen = new Set<string>();
  return getServerListGroups(servers, session)
    .flatMap((g) => g.servers)
    .filter((s) => !seen.has(s.id) && !!seen.add(s.id));
}
