import ScheduledTasksPanel from "@/components/scheduled-tasks/scheduled-tasks-panel";
import { PageHeader } from "@/components/shell/page-header";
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
      <PageHeader
        title="Scheduled Tasks"
        description="Tasks run in the GBX service. A run that is more than 5 minutes late is skipped and marked as missed, and each run is recorded in the audit log."
      />
      <ScheduledTasksPanel serverId={id} />
    </div>
  );
}
