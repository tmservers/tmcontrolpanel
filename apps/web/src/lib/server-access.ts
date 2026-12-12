// A session or an actor's claims; only what the access rules read
export interface Access {
  user: {
    admin: boolean;
    servers: { id: string; role: string }[];
    groups: { id: string; role: string; servers: { id: string }[] }[];
  };
}

const MODERATING = new Set(["Admin", "Moderator"]);

// Servers the user can open, directly or through a group; null means all of them
export function accessibleServerIds(session: Access): string[] | null {
  if (session.user.admin) return null;
  const ids = new Set(session.user.servers.map((s) => s.id));
  for (const group of session.user.groups) {
    for (const server of group.servers) ids.add(server.id);
  }
  return [...ids];
}

// Servers the user moderates or admins, directly or through a group; null means all
export function moderatedServerIds(session: Access): string[] | null {
  if (session.user.admin) return null;
  const ids = new Set(
    session.user.servers.filter((s) => MODERATING.has(s.role)).map((s) => s.id),
  );
  for (const group of session.user.groups) {
    if (!MODERATING.has(group.role)) continue;
    for (const server of group.servers) ids.add(server.id);
  }
  return [...ids];
}

// Groups the user moderates or admins; null means all
export function moderatedGroupIds(session: Access): string[] | null {
  if (session.user.admin) return null;
  return session.user.groups
    .filter((g) => MODERATING.has(g.role))
    .map((g) => g.id);
}
