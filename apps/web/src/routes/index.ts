import { TBreadcrumb } from "@/components/shell/breadcrumbs";

export const routes = {
  dashboard: "/",
  dashboards: {
    index: "/dashboards",
    detail: "/dashboards/:dashboardId",
  },
  servers: {
    settings: "/server/:id/settings",
    game: "/server/:id/game",
    maps: "/server/:id/maps",
    players: "/server/:id/players",
    live: "/server/:id/live",
    files: "/server/:id/files",
    editor: "/server/:id/files/editor",
    plugins: "/server/:id/plugins",
    tmx: "/server/:id/tmx",
    nadeo: "/server/:id/nadeo",
    records: "/server/:id/records",
    advanced: "/server/:id/advanced",
    codriver: "/server/:id/codriver",
    apiKeys: "/server/:id/api-keys",
    scheduledTasks: "/server/:id/scheduled-tasks",
    webhooks: "/server/:id/webhooks",
    watchdog: "/server/:id/watchdog",
    controller: "/server/:id/controller",
    statusPage: "/server/:id/status-page",
    snapshots: "/server/:id/snapshots",
  },
  admin: {
    users: "/admin/users",
    servers: "/admin/servers",
    groups: "/admin/groups",
    roles: "/admin/roles",
    cloud: "/admin/cloud",
    cloudProject: "/admin/cloud/:id",
    cloudMatchEvents: "/admin/cloud/:id/match-events",
    auditLogs: "/admin/audit-logs",
    codriver: "/admin/codriver",
    apiKeys: "/admin/api-keys",
    metrics: "/admin/metrics",
  },
  plugins: {
    index: "/plugins",
    detail: "/plugins/:slug",
  },
  players: "/players",
  playerProfile: "/players/:login",
  apiDocs: "/api/v1/docs",
  settings: "/settings",
  login: "/login",
  privacy: "/privacy",
  guides: "/guides",
};

// Routes that require the trackmania server to be connected.
export const connectionRoutes = [
  routes.servers.settings,
  routes.servers.game,
  routes.servers.maps,
  routes.servers.players,
  routes.servers.live,
  routes.servers.files,
  routes.servers.editor,
  routes.servers.plugins,
  routes.servers.advanced,
];

export const routePermissions = {
  plugins: {
    // Browsing and installing: anyone who administers a server, plus uploaders
    view: ["servers::admin", "group:servers::admin", "plugins:upload"],
    upload: ["plugins:upload"],
  },
  servers: {
    settings: ["servers:id:admin", "group:servers:id:admin"],
    game: {
      mapActions: [
        "servers:id:moderator",
        "servers:id:admin",
        "group:servers:id:moderator",
        "group:servers:id:admin",
      ],
      gameSettings: [
        "servers:id:moderator",
        "servers:id:admin",
        "group:servers:id:moderator",
        "group:servers:id:admin",
      ],
      scriptSettings: [
        "servers:id:moderator",
        "servers:id:admin",
        "group:servers:id:moderator",
        "group:servers:id:admin",
      ],
    },
    maps: [
      "servers:id:moderator",
      "servers:id:admin",
      "group:servers:id:moderator",
      "group:servers:id:admin",
    ],
    players: [
      "servers:id:moderator",
      "servers:id:admin",
      "group:servers:id:moderator",
      "group:servers:id:admin",
    ],
    live: {
      actions: [
        "servers:id:moderator",
        "servers:id:admin",
        "group:servers:id:moderator",
        "group:servers:id:admin",
      ],
    },
    files: ["servers:id:admin", "group:servers:id:admin"],
    plugins: ["servers:id:admin", "group:servers:id:admin"],
    tmx: [
      "servers:id:moderator",
      "servers:id:admin",
      "group:servers:id:moderator",
      "group:servers:id:admin",
    ],
    nadeo: [
      "servers:id:moderator",
      "servers:id:admin",
      "group:servers:id:moderator",
      "group:servers:id:admin",
    ],
    records: {
      view: [
        "servers:id:member",
        "servers:id:moderator",
        "servers:id:admin",
        "group:servers:id:member",
        "group:servers:id:moderator",
        "group:servers:id:admin",
      ],
      actions: [
        "servers:id:moderator",
        "servers:id:admin",
        "group:servers:id:moderator",
        "group:servers:id:admin",
      ],
    },
    advanced: ["servers:id:admin", "group:servers:id:admin"],
    codriver: [
      "servers:id:member",
      "servers:id:moderator",
      "servers:id:admin",
      "group:servers:id:member",
      "group:servers:id:moderator",
      "group:servers:id:admin",
    ],
    apiKeys: ["servers:id:admin", "group:servers:id:admin"],
    scheduledTasks: ["servers:id:admin", "group:servers:id:admin"],
    webhooks: ["servers:id:admin", "group:servers:id:admin"],
    watchdog: ["servers:id:admin", "group:servers:id:admin"],
    controller: ["servers:id:admin", "group:servers:id:admin"],
    statusPage: ["servers:id:admin", "group:servers:id:admin"],
    snapshots: ["servers:id:admin", "group:servers:id:admin"],
  },
  admin: {
    users: {
      view: ["users:view"],
      edit: ["users:edit"],
      delete: ["users:delete"],
    },
    groups: {
      view: [
        "groups:view",
        "groups:create",
        "groups::moderator",
        "groups::admin",
      ],
      create: ["groups:create"],
      edit: ["groups:edit", "groups:id:admin"],
      delete: ["groups:delete", "groups:id:admin"],
      // Only the group's own admins; groups:edit alone does not hand out keys
      apiKeys: ["groups:id:admin"],
      webhooks: ["groups:id:admin"],
      bans: ["groups:id:admin", "groups:id:moderator"],
    },
    servers: {
      view: [
        "servers:view",
        "servers:create",
        "servers::moderator",
        "servers::admin",
      ],
      create: ["servers:create"],
      edit: ["servers:edit", "servers:id:admin"],
      delete: ["servers:delete", "servers:id:admin"],
      clients: {
        view: ["servers:clients:view", "servers::admin"],
        manage: ["servers:clients:manage"],
      },
    },
    roles: {
      view: ["roles:view"],
      create: ["roles:create"],
      edit: ["roles:edit"],
      delete: ["roles:delete"],
    },
    cloud: {
      view: [
        "hetzner:view",
        "hetzner:create",
        "hetzner::moderator",
        "hetzner::admin",
      ],
      create: ["hetzner:create"],
      edit: ["hetzner:edit", "hetzner:id:admin"],
      delete: ["hetzner:delete", "hetzner:id:admin"],
      servers: {
        view: [
          "hetzner:servers:view",
          "hetzner:id:moderator",
          "hetzner:id:admin",
        ],
        create: ["hetzner:servers:create", "hetzner:id:admin"],
        manage: ["hetzner:servers:manage", "hetzner:id:admin"],
        delete: ["hetzner:servers:delete", "hetzner:id:admin"],
      },
    },
    codriver: {
      view: ["codriver:view", "codriver:edit"],
      edit: ["codriver:edit"],
    },
    apiKeys: {
      view: ["api-keys:view", "api-keys:revoke"],
      revoke: ["api-keys:revoke"],
    },
    metrics: {
      view: ["metrics:view"],
    },
    auditLogs: {
      view: [
        "audit-logs:view",
        "servers::admin",
        "groups::admin",
        "group:servers::admin",
        "hetzner::admin",
      ],
      delete: ["audit-logs:delete"],
    },
  },
};

export const breadCrumbs: {
  path: string;
  breadCrumbs: TBreadcrumb[];
}[] = [
  {
    path: routes.dashboard,
    breadCrumbs: [
      {
        label: "Dashboard",
      },
    ],
  },
  {
    path: routes.dashboards.index,
    breadCrumbs: [
      {
        label: "Dashboards",
      },
    ],
  },
  {
    path: routes.dashboards.detail,
    breadCrumbs: [
      {
        label: "Dashboards",
        path: routes.dashboards.index,
      },
      {
        label: "Dashboard",
      },
    ],
  },
  {
    path: routes.players,
    breadCrumbs: [
      {
        label: "Players",
      },
    ],
  },
  {
    path: routes.playerProfile,
    breadCrumbs: [
      {
        label: "Players",
        path: routes.players,
      },
      {
        label: "Profile",
      },
    ],
  },
  {
    path: routes.servers.settings,
    breadCrumbs: [
      {
        label: "Server",
      },
      {
        label: "Settings",
      },
    ],
  },
  {
    path: routes.servers.game,
    breadCrumbs: [
      {
        label: "Server",
      },
      {
        label: "Game",
      },
    ],
  },
  {
    path: routes.servers.maps,
    breadCrumbs: [
      {
        label: "Server",
      },
      {
        label: "Maps",
      },
    ],
  },
  {
    path: routes.servers.players,
    breadCrumbs: [
      {
        label: "Server",
      },
      {
        label: "Players",
      },
    ],
  },
  {
    path: routes.servers.live,
    breadCrumbs: [
      {
        label: "Server",
      },
      {
        label: "Live",
      },
    ],
  },
  {
    path: routes.servers.files,
    breadCrumbs: [
      {
        label: "Server",
      },
      {
        label: "Files",
      },
    ],
  },
  {
    path: routes.servers.editor,
    breadCrumbs: [
      {
        label: "Server",
      },
      {
        label: "Files",
      },
      {
        label: "Editor",
      },
    ],
  },
  {
    path: routes.servers.plugins,
    breadCrumbs: [
      {
        label: "Server",
      },
      {
        label: "Plugins",
      },
    ],
  },
  {
    path: routes.servers.tmx,
    breadCrumbs: [
      {
        label: "Server",
      },
      {
        label: "TMX",
      },
    ],
  },
  {
    path: routes.servers.nadeo,
    breadCrumbs: [
      {
        label: "Server",
      },
      {
        label: "Nadeo",
      },
    ],
  },
  {
    path: routes.servers.records,
    breadCrumbs: [
      {
        label: "Server",
      },
      {
        label: "Records",
      },
    ],
  },
  {
    path: routes.servers.advanced,
    breadCrumbs: [
      {
        label: "Server",
      },
      {
        label: "Advanced",
      },
    ],
  },
  {
    path: routes.servers.apiKeys,
    breadCrumbs: [
      {
        label: "Server",
      },
      {
        label: "API Keys",
      },
    ],
  },
  {
    path: routes.servers.scheduledTasks,
    breadCrumbs: [
      {
        label: "Server",
      },
      {
        label: "Scheduled tasks",
      },
    ],
  },
  {
    path: routes.servers.webhooks,
    breadCrumbs: [
      {
        label: "Server",
      },
      {
        label: "Webhooks",
      },
    ],
  },
  {
    path: routes.servers.watchdog,
    breadCrumbs: [
      {
        label: "Server",
      },
      {
        label: "Health watchdog",
      },
    ],
  },
  {
    path: routes.servers.controller,
    breadCrumbs: [
      {
        label: "Server",
      },
      {
        label: "Server controller",
      },
    ],
  },
  {
    path: routes.servers.statusPage,
    breadCrumbs: [
      {
        label: "Server",
      },
      {
        label: "Status page",
      },
    ],
  },
  {
    path: routes.servers.snapshots,
    breadCrumbs: [
      {
        label: "Server",
      },
      {
        label: "Snapshots",
      },
    ],
  },
  {
    path: routes.admin.users,
    breadCrumbs: [
      {
        label: "Admin",
      },
      {
        label: "Users",
      },
    ],
  },
  {
    path: routes.admin.groups,
    breadCrumbs: [
      {
        label: "Admin",
      },
      {
        label: "Groups",
      },
    ],
  },
  {
    path: routes.admin.roles,
    breadCrumbs: [
      {
        label: "Admin",
      },
      {
        label: "Roles",
      },
    ],
  },
  {
    path: routes.admin.servers,
    breadCrumbs: [
      {
        label: "Admin",
      },
      {
        label: "Servers",
      },
    ],
  },
  {
    path: routes.admin.cloud,
    breadCrumbs: [
      {
        label: "Admin",
      },
      {
        label: "Cloud",
      },
    ],
  },
  {
    path: routes.admin.cloudProject,
    breadCrumbs: [
      {
        label: "Admin",
      },
      {
        label: "Cloud",
        path: routes.admin.cloud,
      },
      {
        label: "Project",
      },
    ],
  },
  {
    path: routes.admin.cloudMatchEvents,
    breadCrumbs: [
      {
        label: "Admin",
      },
      {
        label: "Cloud",
        path: routes.admin.cloud,
      },
      {
        label: "Match events",
      },
    ],
  },
  {
    path: routes.admin.auditLogs,
    breadCrumbs: [
      {
        label: "Admin",
      },
      {
        label: "Audit Logs",
      },
    ],
  },
  {
    path: routes.admin.metrics,
    breadCrumbs: [
      {
        label: "Admin",
      },
      {
        label: "Metrics",
      },
    ],
  },
  {
    path: routes.admin.apiKeys,
    breadCrumbs: [
      {
        label: "Admin",
      },
      {
        label: "API Keys",
      },
    ],
  },
  {
    path: routes.settings,
    breadCrumbs: [
      {
        label: "Settings",
      },
    ],
  },
  {
    path: routes.plugins.index,
    breadCrumbs: [
      {
        label: "Plugins",
      },
    ],
  },
  {
    path: routes.plugins.detail,
    breadCrumbs: [
      {
        label: "Plugins",
        path: routes.plugins.index,
      },
      {
        label: "Plugin",
      },
    ],
  },
];
