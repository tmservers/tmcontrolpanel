import { PageHeader } from "@/components/shell/page-header";
import { ServerWatchdogPanel } from "@/components/watchdog/watchdog-panel";
import { hasPermission } from "@/lib/auth";
import { routePermissions, routes } from "@/routes";
import { redirect } from "next/navigation";

export default async function ServerWatchdogPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const canView = await hasPermission(routePermissions.servers.watchdog, id);
  if (!canView) {
    redirect(routes.dashboard);
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Health watchdog"
        description="Detect an unhealthy server and notify or recover it."
      />
      <ServerWatchdogPanel serverId={id} />
    </div>
  );
}
