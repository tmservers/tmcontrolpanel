import { ServerControllerPanel } from "@/components/controllers/server-controller-panel";
import { PageHeader } from "@/components/shell/page-header";
import { hasPermission } from "@/lib/auth";
import { routePermissions, routes } from "@/routes";
import { redirect } from "next/navigation";

export default async function ServerControllerPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const canView = await hasPermission(routePermissions.servers.controller, id);
  if (!canView) {
    redirect(routes.dashboard);
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Server controller"
        description="Manage the PyPlanet, EvoSC, MiniControl or ManiaControl that runs next to this server."
      />
      <ServerControllerPanel serverId={id} />
    </div>
  );
}
