export type TourId = "admin";

export interface TourStep {
  id: string;
  // data-tour anchor to spotlight; centered card when omitted
  target?: string;
  // Anchor lives in the sidebar, which is a closed sheet on mobile
  sidebar?: boolean;
  title: string;
  body: string | ((ctx: TourContext) => string);
}

export interface TourContext {
  hasServers: boolean;
}

export const tours: Record<TourId, TourStep[]> = {
  admin: [
    {
      id: "welcome",
      title: "Welcome to TMControlPanel",
      body: "This panel runs your Trackmania dedicated servers: settings, maps, players, live matches and plugins. Here's a quick look around.",
    },
    {
      id: "server-switcher",
      target: "server-switcher",
      sidebar: true,
      title: "Your servers",
      body: "Switch between servers here. The pages below always belong to the server you pick. With no servers yet, this takes you to server setup.",
    },
    {
      id: "get-started",
      target: "get-started",
      title: "Add your first server",
      body: "Rent a Hetzner Cloud server with Quick setup, or connect a dedicated server you already run through its XML-RPC port.",
    },
    {
      id: "server-nav",
      target: "server-nav",
      sidebar: true,
      title: "Server pages",
      body: "Live matches, players, maps, game mode and settings of the selected server. Pages that need a connection are disabled while it's offline.",
    },
    {
      id: "dashboard-servers",
      target: "dashboard-servers",
      title: "Server overview",
      body: "Every server you can reach, with its online status. Click one to open it.",
    },
    {
      id: "plugins",
      target: "nav-plugins",
      sidebar: true,
      title: "Plugins",
      body: "Install plugins from the marketplace, then enable and configure them per server.",
    },
    {
      id: "users",
      target: "nav-admin-users",
      sidebar: true,
      title: "Users",
      body: "Everyone who has signed in at least once. Make someone a panel admin, change their permissions or disable their account.",
    },
    {
      id: "groups",
      target: "nav-admin-groups",
      sidebar: true,
      title: "Groups",
      body: "Bundle servers and members. Members get access to every server in the group, and the group can share records between its servers.",
    },
    {
      id: "roles",
      target: "nav-admin-roles",
      sidebar: true,
      title: "Roles",
      body: "Reusable permission sets. Give a user a role instead of ticking permissions one by one.",
    },
    {
      id: "servers",
      target: "nav-admin-servers",
      sidebar: true,
      title: "Servers",
      body: "Add, edit or remove servers and choose who can manage each one.",
    },
    {
      id: "hetzner",
      target: "nav-admin-hetzner",
      sidebar: true,
      title: "Hetzner",
      body: "Manage your Hetzner Cloud projects and the machines your servers run on.",
    },
    {
      id: "audit-logs",
      target: "nav-admin-audit-logs",
      sidebar: true,
      title: "Audit logs",
      body: "Who changed what, and when.",
    },
    {
      id: "account",
      target: "site-user",
      sidebar: true,
      title: "Your account",
      body: "Notifications, your settings and the theme. You can restart this guide from here.",
    },
    {
      id: "done",
      title: "You're all set",
      body: ({ hasServers }) =>
        hasServers
          ? "Pick a server in the switcher to manage it. You can restart this guide from your account menu."
          : "Next up: add your first server with Quick setup or Add server on the dashboard.",
    },
  ],
};

export function stepBody(step: TourStep, ctx: TourContext): string {
  return typeof step.body === "function" ? step.body(ctx) : step.body;
}

export function tourStorageKey(tourId: TourId, userId: string): string {
  return `tmcp:tour:${tourId}:${userId}`;
}

export function isTourDone(
  storage: Pick<Storage, "getItem">,
  tourId: TourId,
  userId: string,
): boolean {
  try {
    return storage.getItem(tourStorageKey(tourId, userId)) === "done";
  } catch {
    // Storage blocked: don't nag on every visit
    return true;
  }
}

export function markTourDone(
  storage: Pick<Storage, "setItem">,
  tourId: TourId,
  userId: string,
): void {
  try {
    storage.setItem(tourStorageKey(tourId, userId), "done");
  } catch {
    // Storage blocked or full; the tour just shows again next time
  }
}

// Indices of the steps to show, decided once when the tour starts
export function planSteps(
  steps: TourStep[],
  isAvailable: (step: TourStep) => boolean,
): number[] {
  return steps.flatMap((step, i) => (isAvailable(step) ? [i] : []));
}
