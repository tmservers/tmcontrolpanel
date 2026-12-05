import { PageHeader } from "@/components/shell/page-header";
import { StatusPagePanel } from "@/components/status-page/status-page-panel";
import { hasPermission } from "@/lib/auth";
import { routePermissions, routes } from "@/routes";
import { redirect } from "next/navigation";

export default async function ServerStatusPageSettings({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const canView = await hasPermission(routePermissions.servers.statusPage, id);
  if (!canView) {
    redirect(routes.dashboard);
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Public status page"
        description="Share a live status page for this server that needs no login."
      />
      <StatusPagePanel serverId={id} />
    </div>
  );
}
