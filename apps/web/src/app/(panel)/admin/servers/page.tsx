import { PageHeader } from "@/components/shell/page-header";
import { PaginationTable } from "@/components/table/pagination-table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { auth, hasPermission } from "@/lib/auth";
import { routePermissions, routes } from "@/routes";
import { getRecentlyCreatedHetznerServers } from "@/services/hetzner/servers";
import { redirect } from "next/navigation";
import { createActions } from "./actions";
import AdminClusterPage from "./cluster";
import { createColumns } from "./columns";

export default async function AdminServersPage() {
  const canView = await hasPermission(routePermissions.admin.servers.view);
  if (!canView) {
    redirect(routes.dashboard);
  }

  const [canCreate, canQuickSetup, session, { data: recentlyCreatedServers }] =
    await Promise.all([
      hasPermission(routePermissions.admin.servers.create),
      hasPermission(routePermissions.admin.hetzner.create),
      auth(),
      getRecentlyCreatedHetznerServers(),
    ]);
  const canViewClients = session?.user.admin === true;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Servers"
        description="Every dedicated server the panel connects to, and the GBX workers holding their connections."
      />
      {canViewClients ? (
        <Tabs defaultValue="servers" className="w-full">
          <TabsList className="w-full">
            <TabsTrigger value="servers">Servers</TabsTrigger>
            <TabsTrigger value="cluster">Cluster</TabsTrigger>
          </TabsList>

          <TabsContent value="servers">
            <PaginationTable
              createColumns={createColumns}
              endpoint="/api/servers"
              actions={createActions}
              actionsAllowed={canCreate}
              actionsArgs={{ recentlyCreatedServers, canQuickSetup }}
              filter
            />
          </TabsContent>

          <TabsContent value="cluster">
            <AdminClusterPage
              canManage={await hasPermission(["servers:clients:manage"])}
            />
          </TabsContent>
        </Tabs>
      ) : (
        <PaginationTable
          createColumns={createColumns}
          endpoint="/api/servers"
          actions={createActions}
          actionsAllowed={canCreate}
          actionsArgs={{ recentlyCreatedServers, canQuickSetup }}
          filter
        />
      )}
    </div>
  );
}
