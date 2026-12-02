import { PageHeader } from "@/components/shell/page-header";
import { SnapshotsPanel } from "@/components/snapshots/snapshots-panel";
import { hasPermission } from "@/lib/auth";
import { routePermissions, routes } from "@/routes";
import { redirect } from "next/navigation";

export default async function ServerSnapshotsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const canView = await hasPermission(routePermissions.servers.snapshots, id);
  if (!canView) {
    redirect(routes.dashboard);
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Snapshots"
        description="Save, compare and restore this server's settings, mode, map list and plugin config."
      />
      <SnapshotsPanel serverId={id} />
    </div>
  );
}
