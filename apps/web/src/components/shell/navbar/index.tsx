import { auth, hasPermission } from "@/lib/auth";
import { routePermissions } from "@/routes";
import { Icon } from "@tabler/icons-react";
import NavAdmin from "./nav-admin";
import NavFooter from "./nav-footer";
import NavPages from "./nav-pages";
import ServerNav from "./server-nav";

export interface NavItem {
  id?: number;
  name: string;
  url?: string;
  icon: Icon;
  items?: NavItem[];
  isActive?: boolean;
  auth?: boolean;
  tour?: string;
}

export interface NavGroup {
  name?: string;
  items: NavItem[];
}

export default async function Navbar() {
  const session = await auth();

  const canViewUsers = await hasPermission(routePermissions.admin.users.view);
  const canViewGroups = await hasPermission(routePermissions.admin.groups.view);
  const canViewServers = await hasPermission(
    routePermissions.admin.servers.view,
  );
  const canViewRoles = await hasPermission(routePermissions.admin.roles.view);
  const canViewHetzner = await hasPermission(
    routePermissions.admin.hetzner.view,
  );
  const canViewAuditLogs = await hasPermission(
    routePermissions.admin.auditLogs.view,
  );
  const canViewPlugins = await hasPermission(routePermissions.plugins.view);

  const canViewCodriver = await hasPermission(
    routePermissions.admin.codriver.view,
  );

  const canViewApiKeys = await hasPermission(
    routePermissions.admin.apiKeys.view,
  );

  const canViewMetrics = await hasPermission(
    routePermissions.admin.metrics.view,
  );

  const canViewAdmin =
    canViewMetrics ||
    canViewApiKeys ||
    canViewCodriver ||
    canViewUsers ||
    canViewGroups ||
    canViewServers ||
    canViewRoles ||
    canViewHetzner ||
    canViewAuditLogs;

  return (
    <>
      {session && (
        <ServerNav
          showAdminGroups={
            !!session.user.admin && session.user.adminGroups.length > 0
          }
        />
      )}
      {session && <NavPages showPlugins={canViewPlugins} />}
      {session && canViewAdmin && (
        <NavAdmin
          canViewUsers={canViewUsers}
          canViewGroups={canViewGroups}
          canViewServers={canViewServers}
          canViewRoles={canViewRoles}
          canViewHetzner={canViewHetzner}
          canViewAuditLogs={canViewAuditLogs}
          canViewCodriver={canViewCodriver}
          canViewApiKeys={canViewApiKeys}
          canViewMetrics={canViewMetrics}
        />
      )}
      <NavFooter />
    </>
  );
}
