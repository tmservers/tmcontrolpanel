import { PageHeader } from "@/components/shell/page-header";
import { PaginationTable } from "@/components/table/pagination-table";
import { hasPermission } from "@/lib/auth";
import { routePermissions, routes } from "@/routes";
import { redirect } from "next/navigation";
import { createActions } from "./actions";
import { createColumns } from "./columns";

export default async function AdminCloudPage() {
  const canView = await hasPermission(routePermissions.admin.cloud.view);
  if (!canView) {
    redirect(routes.dashboard);
  }

  const canCreate = await hasPermission(routePermissions.admin.cloud.create);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Cloud"
        description="Connect Hetzner Cloud, Amazon Lightsail or Amazon EC2 projects, or your own VPS, to manage dedicated server hosts."
      />
      <PaginationTable
        endpoint="/api/cloud/projects"
        createColumns={createColumns}
        actions={createActions}
        actionsAllowed={canCreate}
        filter
      />
    </div>
  );
}
