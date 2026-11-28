import ScheduledTasksPanel from "@/components/scheduled-tasks/scheduled-tasks-panel";
import { hasPermission } from "@/lib/auth";
import { routePermissions, routes } from "@/routes";
import { redirect } from "next/navigation";

export default async function ServerScheduledTasksPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const canView = await hasPermission(
    routePermissions.servers.scheduledTasks,
    id,
  );
  if (!canView) {
    redirect(routes.dashboard);
  }

  return (
    <div className="flex flex-col gap-6">
      <ScheduledTasksPanel serverId={id} />
    </div>
  );
}
